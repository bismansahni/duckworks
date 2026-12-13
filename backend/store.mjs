import { valid, overloaded, warningMs } from './plan.mjs'
export { valid }
// A small working set for workflow steps and a separate, append-only JSON Lines
// trace for the player. All D1 statements bind values. No cross-request cache.
export const sql = {
  head: 'SELECT version, data FROM cycles WHERE id = ?1',
  // SQLite CASE is lazy. Matching versions return only the version number.
  snapshot: `SELECT version,
    CASE WHEN version <> ?2 THEN data END AS data,
    CASE WHEN version <> ?2 THEN substr(trace, ?3 + 1) END AS tail
    FROM cycles WHERE id = ?1`,
  update: `UPDATE cycles SET version = version + 1, data = ?3,
    trace = trace || ?4, result = coalesce(result, ?5)
    WHERE id = ?1 AND version = ?2`,
  scores: 'SELECT variant, completed AS n, successes AS success FROM scores',
  purge: `DELETE FROM cycles WHERE id IN (
    SELECT id FROM cycles WHERE expires <= ?1 ORDER BY expires LIMIT 500
  )`,
}

export function emptyCycle(base, stages) {
  if (!valid(base, stages)) throw new RangeError('Invalid machine settings')
  return {
    id: crypto.randomUUID(),
    version: 1,
    started: Date.now(),
    phase: 'starting',
    base,
    stages,
    stage: 0,
    count: '1',
    packed: [],
    slips: [],
    turbo: false,
    split: false,
    seen: {},
    logs: [],
  }
}

function pack({ id, version, logs, ...data }) {
  return JSON.stringify(data)
}

function unpack(id, row) {
  return { ...JSON.parse(row.data), id, version: row.version, logs: [] }
}

function view(s, offset, tail) {
  const { seen, ...data } = s
  // D1 substr() counts Unicode code points. Do not use UTF-16 string.length.
  const logs = tail
    ? tail
        .trimEnd()
        .split('\n')
        .map((line) => JSON.parse(line))
    : []
  return { ...data, logs, offset, cursor: offset + Array.from(tail).length }
}

export class CycleExpired extends Error {}

export async function create(db, base, stages) {
  const s = emptyCycle(base, stages)
  await db
    .prepare('INSERT INTO cycles (id, data, expires) VALUES (?1, ?2, ?3)')
    .bind(s.id, pack(s), s.started + 7 * 86400000)
    .run()
  return view(s, 0, '')
}

export async function snapshot(db, id, version = 0, offset = 0) {
  const row = await db.prepare(sql.snapshot).bind(id, version, offset).first()
  if (!row) throw new CycleExpired()
  if (row.version === version) return null
  return view(unpack(id, row), offset, row.tail)
}

export async function read(db, id) {
  const row = await db.prepare(sql.head).bind(id).first()
  if (!row) throw new CycleExpired()
  return unpack(id, row)
}

// A mutation is a synchronous, side-effect-free function of a fresh state.
// If a button press or independent step wins the same revision, recompute the
// mutation on the new version. A failed guard never overwrites another writer.
export async function change(db, id, mutate, forPlayer = false) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const s = await read(db, id)
    const before = pack(s)
    const value = mutate(s)
    if (value instanceof Promise) throw Error('Cycle changes must be synchronous')
    const data = pack(s)
    if (!s.logs.length && data === before) return forPlayer ? { value } : value
    const tail = s.logs.map((log) => JSON.stringify(log) + '\n').join('')
    const score = s.phase === 'done' && typeof s.score === 'boolean' ? Number(s.score) : null
    const statement = db
      .prepare(sql.update + (forPlayer ? ' RETURNING trace' : ''))
      .bind(id, s.version, data, tail, score)
    if (forPlayer) {
      const row = await statement.first()
      if (row) return { value, state: view({ ...s, version: s.version + 1 }, 0, row.trace) }
    } else if ((await statement.run()).meta.changes) return value
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 2 ** attempt))
  }
  throw Error('Too many concurrent updates to the cycle')
}

export async function outcomes(db) {
  const { results } = await db.prepare(sql.scores).all()
  return Object.fromEntries(results.map(({ variant, n, success }) => [variant, { n, success }]))
}

export async function purge(db, now = Date.now()) {
  // Bound the scheduled work even if a large backlog is present.
  for (let i = 0; i < 10; i++) {
    if ((await db.prepare(sql.purge).bind(now).run()).meta.changes < 500) break
  }
}

export function record(s, key, day, note, run) {
  if (s.seen[key]) return false
  s.seen[key] = 1
  s.logs.push({ key, day, note, at: Date.now(), run })
  return true
}

// Compress the computation, never the answer. Each lot gets its share of
// the quotient and possibly one of the remaining ducks.
export function quota(n, slot, lots) {
  const size = BigInt(lots)
  return n / size + (BigInt(slot) < n % size ? 1n : 0n)
}

// A single conveyor can handle the normal feed rate. At double speed
// its buffer fills in five seconds. A second belt handles the extra flow.
export function beginJam(s, run, now = Date.now()) {
  if (!overloaded(s) || now < s.jamAt || !['starting', 'running'].includes(s.phase)) return false
  s.phase = 'jam'
  s.asked = now
  record(s, 'alarm', 5, 'Turbo filled the only belt. The crew arrives in 8 seconds unless you clear it.', run)
  return true
}

export function clearJam(s, who, run, now = Date.now()) {
  if (s.phase !== 'jam') return false
  s.phase = 'running'
  s.fixed = who
  s.turbo = false
  s.clearedAt = now
  if (who === 'player')
    record(s, 'cancel', 5, 'Operator cleared the belt and called off the crew. Normal speed restored.')
  else record(s, 'crew', 5, 'Crew cleared the belt and restored normal speed.', run)
  return true
}

export function act(s, action, now = Date.now()) {
  if (s.phase === 'done' && action === 'test' && !s.testing) {
    s.testing = true
    return 'test'
  }
  if (action === 'clear' && clearJam(s, 'player', undefined, now)) return 'cleared'
  if (!['starting', 'running'].includes(s.phase) || s.stage >= s.stages) return
  if (action === 'turbo' && !s.turbo && !s.fixed) {
    s.turbo = true
    record(s, 'turbo', 1, 'Turbo halves the delay between cuts.')
    if (s.split) return 'engaged'
    s.jamAt = now + warningMs
    record(s, 'warning', 5, 'Double feed on one belt. Five seconds to open a second belt.')
    return 'overload'
  }
  if (action === 'split' && !s.split) {
    const risk = overloaded(s)
    if (risk && now >= s.jamAt) return
    s.split = true
    s.splitAt = now
    record(s, 'split', 1, 'Second belt open. The two loading bays share the order.')
    if (risk) {
      record(s, 'prevented', 5, 'Two belts can handle Turbo. Cancelled the jam timer.')
      return 'balanced'
    }
    return 'engaged'
  }
}

// Check capacity and stamp in the same D1 revision. A faster tap on either
// control forces a retry against the new state before this cut can commit.
export function tryCut(s, stage, run, now = Date.now()) {
  if (s.phase === 'jam' || (overloaded(s) && (now >= s.jamAt || stage === s.stages))) return false
  advance(s, stage, run)
  return true
}

export function advance(s, stage, run) {
  if (stage > s.stages || stage < 1 || s.phase === 'jam') throw Error('Press interlock')
  // One or two presses per durable write. Each physical split remains
  // visible in the trace and contributes exactly one multiplication.
  while (s.stage < stage) {
    s.count = String(BigInt(s.count) * BigInt(s.base))
    ++s.stage
    record(s, 'press-' + s.stage, 1, 'Splitter ' + s.stage + ' · ' + s.count + ' pieces', run)
  }
  return { stage: s.stage, count: s.count }
}

export function finish(s, run) {
  if (s.phase === 'done') return
  if (
    s.phase === 'jam' ||
    overloaded(s) ||
    (s.lots &&
      (s.slips.length !== s.lots || s.slips.reduce((n, x) => n + BigInt(x.units), 0n) !== BigInt(s.count))) ||
    s.stage !== s.stages ||
    s.packed.length !== s.bays ||
    s.packed.reduce((v, lot) => v + BigInt(lot.size), 0n) !== BigInt(s.count) ||
    BigInt(s.count) !== BigInt(s.base) ** BigInt(s.stages)
  )
    throw Error('Manifest mismatch')
  s.phase = 'done'
  s.ended = Date.now()
  // Existing D1 repair statistics only cover actual jams. A smooth run
  // contributes to the separate Inngest evaluation, never to repair data.
  if (s.fixed) s.score = s.fixed === 'player' && s.clearedAt - s.asked <= 7000
  const unassisted = s.fixed !== 'crew'
  record(
    s,
    'outcome',
    12,
    (s.variant || 'Supervisor') +
      ' · ' +
      (unassisted ? 'finished without a crew visit' : 'crew assistance needed'),
    run,
  )
  record(s, 'done', 1, 'Exact total checked against every shipping bay.', run)
  return unassisted
}
