import { plan, overloaded, crewMs } from './plan.mjs'
import { Inngest, NonRetriableError, experiment } from 'inngest'
import { scoreMiddleware } from 'inngest/experimental'
import { serve } from 'inngest/cloudflare'
import {
  change as edit,
  read as load,
  record,
  valid,
  quota,
  tryCut,
  beginJam,
  clearJam,
  finish,
} from './store.mjs'

// Bind secrets and D1 for this request only. Polls never instantiate the SDK.
export function sender(env) {
  const local = Boolean(env.DUCKWORKS_DEV_URL)
  return new Inngest({
    id: 'duckworks',
    isDev: local,
    ...(local
      ? { baseUrl: env.DUCKWORKS_DEV_URL }
      : {
          eventKey: env.INNGEST_EVENT_KEY,
          signingKey: env.INNGEST_SIGNING_KEY,
        }),
    middleware: [scoreMiddleware()],
  })
}

export function handleInngest(request, env) {
  const client = sender(env)
  const change = (id, action) => edit(env.DB, id, action)
  const read = (id) => load(env.DB, id)
  const key = 'event.data.id'
  const trigger = (event) => ({ event: 'duckworks/' + event })
  const signal = (name, id, extra = {}) => ({ name: 'duckworks/' + name, data: { id, ...extra } })
  const match = 'data.id'

  // A second event and an explicit post-timeout check close the wait-registration
  // race. A checkpoint never counts an uncommitted child as complete.
  async function until(step, id, name, test) {
    for (let i = 0; i < 15; i++) {
      const done = await step.run(name + '-check-' + i, async () => test(await read(id)))
      if (done) return
      await step.waitForEvent(name + '-wait-' + i, {
        ...trigger(name),
        match,
        timeout: i < 2 ? '2s' : '5s',
      })
    }
    throw new NonRetriableError('Timed out waiting for ' + name)
  }

  const check = client.createFunction(
    { id: 'inspect-mould', triggers: trigger('check'), retries: 2 },
    async ({ event, step, runId }) => {
      const spec = await step.run('safety-lock', () =>
        change(event.data.id, (s) => {
          if (!valid(s.base, s.stages) || s.phase === 'done') {
            record(
              s,
              'rejected',
              2,
              'Sealed order. Refused a duplicate production run without retries.',
              runId,
            )
            return null
          }
          record(s, 'guard', 2, 'Safety check passed. Sealed orders cannot be repeated.', runId)
          const spec = plan(s.base, s.stages)
          s.lots = spec.lots
          s.rig = spec.rig
          record(
            s,
            'plan',
            3,
            'Engineer approved ' +
              spec.stages +
              ' splitters, ' +
              spec.lots +
              ' batches and the ' +
              spec.rig.toLowerCase() +
              '.',
            runId,
          )
          return spec
        }),
      )
      if (!spec) throw new NonRetriableError('Invalid or already fulfilled order')
      return spec
    },
  )

  // Reserve the full order with at most five jobs sharing four slots.
  const mould = client.createFunction(
    {
      id: 'cast-lot',
      triggers: trigger('cast'),
      concurrency: { limit: 4, key },
      priority: { run: 'event.data.gold == true ? 60 : 0' },
    },
    async ({ event, step, runId }) => {
      const { id, slot, gold, base, total, lots } = event.data
      const units = await step.run('weigh-rubber', () =>
        change(id, (s) => {
          const n = String(quota(BigInt(total ?? base), slot, lots ?? 4))
          record(
            s,
            'lot-' + slot,
            gold ? 10 : 6,
            gold
              ? 'Royal batch · ' + n + ' moulds · +60 s queue priority.'
              : 'Batch ' + (slot + 1) + ' · ' + n + ' moulds. Four shared stations.',
            runId,
          )
          return n
        }),
      )
      await step.sendEvent('manifest', { ...signal('slip', id, { slot, units }), id: id + '-slip-' + slot })
    },
  )

  const bundle = client.createFunction(
    {
      id: 'bundle-slips',
      triggers: trigger('slip'),
      batchEvents: { maxSize: 4, key, timeout: '2s' },
    },
    async ({ events, step, runId }) => {
      const { id } = events[0].data
      const ready = await step.run('weigh-batch', () =>
        change(id, (s) => {
          for (const {
            data: { slot, units },
          } of events)
            if (!s.slips.some((x) => x.slot === slot)) s.slips.push({ slot, units })
          record(
            s,
            'batch-' + events.map((e) => e.data.slot).join('-'),
            11,
            events.length + (events.length === 1 ? ' mould slip' : ' mould slips') + ' · one manifest write.',
            runId,
          )
          if (s.slips.length !== (s.lots ?? 4)) return false
          const expected = s.lots ? BigInt(s.base) ** BigInt(s.stages) : BigInt(s.base)
          if (s.slips.reduce((n, x) => n + BigInt(x.units), 0n) !== expected)
            throw new NonRetriableError('Batch size mismatch')
          s.ready = true
          return true
        }),
      )
      if (ready) await step.sendEvent('press-ready', { ...signal('ready', id), id: id + '-ready' })
    },
  )

  const repair = client.createFunction(
    {
      id: 'repair-crew',
      triggers: trigger('overload'),
      cancelOn: [{ ...trigger('manual'), match }],
    },
    async ({ event, step, runId }) => {
      const { id, jamAt } = event.data
      // Inngest schedules sleeps at second resolution. An early wake-up
      // must never discard a pending timer or shorten the prevention window.
      await step.sleepUntil('buffer-full', new Date(jamAt))
      const check = () =>
        change(id, (s) => {
          if (!overloaded(s)) return false
          if (Date.now() < s.jamAt) return 'early'
          return beginJam(s, runId)
        })
      let active = await step.run('take-call', check)
      if (active === 'early') {
        await step.sleep('finish-countdown', '1s')
        active = await step.run('recheck-belt', check)
      }
      if (active !== true) return
      await step.sleep('crew-travel', crewMs / 1000 + 's')
      const fixed = await step.run('clear-belt', () => change(id, (s) => clearJam(s, 'crew', runId)))
      if (fixed) await step.sendEvent('repaired', { ...signal('cleared', id), id: id + '-autofix' })
    },
  )

  const ship = client.createFunction(
    {
      id: 'pack-freight',
      triggers: trigger('ship'),
      throttle: { key, limit: 2, period: '1s', burst: 2 },
    },
    async ({ event, step, runId }) => {
      const { id, slot } = event.data
      if (!slot && event.data.bays === 1) await step.sleep('single-loader', '1s')
      const full = await step.run('seal-crates', () =>
        change(id, (s) => {
          if (!s.packed.some((x) => x.slot === slot)) {
            const size = quota(BigInt(s.count), slot, s.bays).toString()
            s.packed.push({ slot, size })
            record(
              s,
              'bay-' + slot,
              7,
              'Bay ' + (slot + 1) + ' sealed · at most two dispatches per second.',
              runId,
            )
          }
          return s.packed.length === s.bays
        }),
      )
      if (full) await step.sendEvent('packed', { ...signal('packed', id), id: id + '-packed' })
    },
  )

  const produce = client.createFunction(
    {
      id: 'multiply-ducks',
      triggers: trigger('dial'),
      debounce: { key, period: '1s', timeout: '3s' },
      onFailure: async ({ event, step }) => {
        await step.run('report', () =>
          change(event.data.event.data.id, (s) => {
            if (s.phase !== 'done') s.phase = 'failed'
            record(s, 'failed', 1, 'Factory stopped. Start another order.')
          }),
        )
      },
    },
    async ({ event, step, group, runId }) => {
      const { id, readings } = event.data
      const accepted = await step.run('lock-dials', () =>
        change(id, (s) => {
          if (s.controller && s.controller !== runId) return false
          s.controller = runId
          if (s.phase === 'starting') s.phase = 'running'
          record(
            s,
            'settle',
            8,
            readings + ' dial reading' + (readings === 1 ? '' : 's') + ' · one order.',
            runId,
          )
          record(s, 'start', 1, 'One block of rubber loaded. Settings locked.', runId)
          return true
        }),
      )
      if (!accepted) return
      // Compare two supervisors' prevention cues and repair tools. Both
      // are scored on whether this order ships without a crew visit.
      const { variant, experimentRef, result } = await group.experiment('belt-supervisor', {
        variants: {
          vacuum: () => step.run('frank', () => 'Prevent jam'),
          spring: () => step.run('bob', () => 'Share the load'),
        },
        select: experiment.weighted({ vacuum: 50, spring: 50 }),
      })
      const {
        base,
        stages,
        total,
        lots = 4,
        cuts,
      } = await step.invoke('commission-press', { function: check, data: { id } })
      await step.sendEvent(
        'cast-first-wave',
        Array.from({ length: lots }, (_, slot) => ({
          ...signal('cast', id, { slot, base, total, lots, gold: slot === 0 }),
          id: id + '-lot-' + slot,
        })),
      )
      await step.run('track-moulds', () =>
        change(id, (s) => {
          s.variant = variant
          s.cue = result
          record(
            s,
            'experiment',
            12,
            (variant === 'vacuum' ? 'Frank' : 'Bob') +
              ' is supervising. Measuring completion without a crew visit.',
            runId,
          )
          record(s, 'fan', 9, lots + ' parallel jobs reserved the final moulds.', runId)
          record(s, 'wait', 4, 'Waiting for all mould batches to report ready.', runId)
        }),
      )
      // Registration can race a fast manifest. Confirm the committed
      // state after the event or timeout and retry only while incomplete.
      await step.waitForEvent('moulds-ready', { ...trigger('ready'), match, timeout: '2s' })
      await until(step, id, 'ready', (s) => s.ready || (!s.lots && s.slips.length === 4))
      const waves = cuts?.length ?? Math.min(6, stages)
      for (let i = 1; i <= waves; i++) {
        const speed = await step.run('shift-' + i, async () => (await read(id)).turbo)
        await step.sleep('press-cycle-' + i, speed ? '1s' : '2s')
        const cut = cuts?.[i - 1] ?? Math.ceil((i * stages) / waves)
        const blocked = await step.run('stamp-' + i, () =>
          change(id, (s) => {
            if (i === 1)
              record(
                s,
                'press-clock',
                5,
                'First press cycle waited ' +
                  (speed ? 'one second at Turbo speed.' : 'two seconds at normal speed.'),
                runId,
              )
            if (tryCut(s, cut, runId)) return null
            record(s, 'interlock', 4, 'Waiting for the second belt or a repair before continuing.', runId)
            return { jamAt: s.jamAt }
          }),
        )
        if (blocked) {
          // The same event ID protects the handoff if an HTTP request
          // committed Turbo in D1 but was interrupted before dispatch.
          await step.sendEvent('ensure-timer', { ...signal('overload', id, blocked), id: id + '-overload' })
          await until(step, id, 'cleared', (s) => !overloaded(s) && s.phase !== 'jam')
          await step.run('resume-cut-' + i, () =>
            change(id, (s) => {
              if (!tryCut(s, cut, runId)) throw Error('Press is still blocked')
              record(s, 'restart', 4, 'Belt moving again.', runId)
            }),
          )
        }
      }
      const bays = await step.run('open-bays', () =>
        change(id, (s) => {
          record(s, 'moulded', 1, 'Moulded one duck from each of ' + s.count + ' rubber pieces.', runId)
          s.phase = 'shipping'
          s.bays = s.split ? 2 : 1
          return s.bays
        }),
      )
      await step.sendEvent(
        'dispatch-freight',
        Array.from({ length: bays }, (_, slot) => ({
          ...signal('ship', id, { slot, bays }),
          id: id + '-ship-' + slot,
        })),
      )
      await until(step, id, 'packed', (s) => s.packed.length === bays)
      const receipt = await step.run('sign-receipt', () =>
        change(id, (s) => {
          finish(s, runId)
          return { ducks: s.count, crew: s.fixed ?? 'unneeded' }
        }),
      )
      await client.score.experiment({
        name: 'completed-without-crew',
        value: receipt.crew !== 'crew',
        experiment: experimentRef,
      })
      return receipt
    },
  )
  return serve({ client, functions: [produce, check, mould, bundle, repair, ship] })(request, env)
}
