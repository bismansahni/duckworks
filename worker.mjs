import { handleInngest, sender } from './backend/workflow.mjs'
import { create, change, valid, act, snapshot, outcomes, purge, CycleExpired } from './backend/store.mjs'

const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } })
const error = (message, status) => json({ message }, status)
const cyclePath =
  /^\/api\/cycles\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})(?:\/(turbo|split|clear|test))?$/

async function route(request, env) {
  const { pathname, hostname } = new URL(request.url)
  const { method, headers } = request
  const db = env.DB
  const local = env.DUCKWORKS_DEV_URL
  if (
    !db ||
    (local
      ? !['localhost', '127.0.0.1'].includes(hostname) || !/^http:\/\/127\.0\.0\.1:\d+$/.test(local)
      : !(env.INNGEST_EVENT_KEY && env.INNGEST_SIGNING_KEY))
  ) {
    return error('Workflow service is not configured.', 503)
  }
  // Pass the untouched body and headers to the official signature verifier.
  if (pathname === '/api/inngest') return handleInngest(request, env)
  if (method === 'GET' && pathname === '/api/health') {
    if (local) {
      const response = await fetch(local + '/dev', { signal: AbortSignal.timeout(1500) })
      if (!response.ok || !(await response.text()).includes('duckworks')) return json({ ready: false }, 503)
    }
    return json({ ready: true, mode: local ? 'local' : 'cloud' })
  }
  if (method === 'GET' && pathname === '/api/experiment') return json(await outcomes(db))
  if (
    method === 'POST' &&
    (!/^application\/json(?:;|$)/i.test(headers.get('Content-Type') || '') ||
      headers.get('Sec-Fetch-Site') === 'cross-site')
  )
    return error('Invalid request.', 403)
  if (method === 'POST' && pathname === '/api/cycles') {
    if (Number(headers.get('Content-Length')) > 512) return error('Order too long.', 413)
    const order = await request.json().catch(() => null)
    if (!valid(order?.base, order?.stages)) return error('Use 2–16 pieces and 1–12 machines.', 400)
    const { success } = await env.STARTS.limit({ key: headers.get('CF-Connecting-IP') || 'local' })
    if (!success) return error('Give the factory a minute to cool down.', 429)
    const cycle = await create(db, order.base, order.stages)
    const { id } = cycle
    // Replay the last few dial changes as a burst. The accepted order in D1
    // is authoritative even if the readings arrive out of order.
    const edits = Array.isArray(order.edits)
      ? order.edits.filter((e) => valid(e?.base, e?.stages)).slice(-3)
      : []
    await sender(env).send(
      [...edits, { base: cycle.base, stages: cycle.stages }].map(({ base, stages }, i) => ({
        id: id + '-dial-' + i,
        name: 'duckworks/dial',
        data: { id, base, stages, readings: edits.length + 1 },
      })),
    )
    return json({ ...cycle, serverTime: Date.now() }, 201)
  }

  const match = cyclePath.exec(pathname)
  if (!match) return error('Not found.', 404)
  const [, id, action] = match
  if (method === 'GET' && !action) {
    const tag = /^([0-9]{1,10})$/.exec(headers.get('X-Cycle-Version') || '')
    const version = tag ? Number(tag[1]) : 0
    const offset = version ? Number(headers.get('X-Trace-Offset') || 0) : 0
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2000000) return error('Invalid cursor.', 400)
    const s = await snapshot(db, id, version, offset)
    if (!s) return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } })
    return json({ ...s, serverTime: Date.now() })
  }
  if (method !== 'POST' || !action) return error('Unsupported method.', 405)
  const { value: signal, state } = await change(db, id, (s) => act(s, action), true)
  if (!signal) return error('That move is unavailable in this phase.', 409)
  if (signal === 'overload') {
    await sender(env).send({
      name: 'duckworks/overload',
      data: { id, jamAt: state.jamAt },
      id: id + '-overload',
    })
  } else if (signal === 'cleared' || signal === 'balanced') {
    await sender(env).send([
      { name: 'duckworks/cleared', data: { id }, id: id + '-cleared' },
      { name: 'duckworks/manual', data: { id }, id: id + '-manual' },
    ])
  } else if (signal === 'test') {
    await sender(env).send({ name: 'duckworks/check', data: { id }, id: id + '-test' })
  }
  return state ? json({ ...state, serverTime: Date.now() }) : new Response(null, { status: 204 })
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env)
    } catch (e) {
      if (e instanceof CycleExpired) return error('Cycle expired.', 404)
      console.error('Factory request failed', e.name, env.DUCKWORKS_DEV_URL ? e.message : '')
      return error('Cannot reach the workflow service. Please retry.', 503)
    }
  },
  async scheduled(controller, env) {
    await purge(env.DB, controller.scheduledTime)
  },
}
