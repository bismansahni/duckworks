import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { getPlatformProxy, unstable_splitSqlQuery } from 'wrangler'
import {
  sql,
  create,
  emptyCycle,
  snapshot,
  change,
  record,
  valid,
  quota,
  advance,
  act,
  finish,
  outcomes,
  purge,
  CycleExpired,
} from '../backend/store.mjs'

process.env.WRANGLER_REGISTRY_PATH = process.cwd() + '/.local/test-registry'
process.env.WRANGLER_SEND_METRICS = 'false'
const proxy = await getPlatformProxy({ persist: false, remoteBindings: false })
test.after(() => proxy.dispose())
const db = proxy.env.DB
const migration = readFileSync(new URL('../migrations/0001_cycles.sql', import.meta.url), 'utf8')
await db.batch(unstable_splitSqlQuery(migration).map((statement) => db.prepare(statement)))

test('accept only bounded whole numbers', () => {
  for (const x of ['8', 7.4, null, 0, -10, 1, 17, 1000000000, true]) assert.equal(valid(x, 8), false)
  for (const n of [0, 1.5, 13, 100, 1000000000]) assert.equal(valid(8, n), false)
  assert.equal(valid(16, 12), true)
})
test('large multi-press jobs preserve every digit of every lot', () => {
  for (const [base, stages] of [
    [2, 1],
    [8, 2],
    [16, 4],
    [3, 12],
    [16, 12],
  ]) {
    const s = emptyCycle(base, stages)
    s.phase = 'running'
    for (let i = 1; i <= stages; i += 7) advance(s, i)
    advance(s, stages)
    advance(s, stages)
    assert.equal(s.count, (BigInt(base) ** BigInt(stages)).toString())
    const n = BigInt(s.count)
    s.fixed = 'crew'
    s.bays = 2
    assert.throws(() => finish(s), /mismatch/)
    s.packed = [0, 1].map((slot) => ({ slot, size: quota(n, slot, 2).toString() }))
    finish(s)
    assert.equal(s.phase, 'done')
    assert.equal(act(s, 'split'), undefined)
    assert.equal(act(s, 'test'), 'test')
    assert.equal(act(s, 'test'), undefined)
  }
})
test('a jam halts production and can only be cleared once', () => {
  const s = emptyCycle(8, 4)
  s.phase = 'jam'
  assert.throws(() => advance(s, 1), /interlock/)
  assert.equal(act(s, 'clear'), 'cleared')
  assert.equal(act(s, 'clear'), undefined)
  assert.equal(s.fixed, 'player')
  assert.equal(advance(s, 1).count, '8')
  assert.equal(s.turbo, false)
  assert.equal(act(s, 'turbo'), undefined)
})
test('D1 does not lose concurrent updates from independent jobs', async () => {
  const { id } = await create(db, 9, 4)
  await Promise.all(Array.from({ length: 6 }, (_, i) => change(db, id, (s) => s.slips.push(i))))
  assert.deepEqual((await snapshot(db, id)).slips.sort(), [0, 1, 2, 3, 4, 5])
})
test('a rejected action and a rolled-back mutation write nothing', async () => {
  const { id } = await create(db, 8, 4)
  await assert.rejects(
    change(db, id, (s) => {
      s.count = 0
      throw Error('oops')
    }),
    /oops/,
  )
  await change(db, id, () => undefined)
  assert.equal(await snapshot(db, id, 1), null)
  assert.equal((await snapshot(db, id)).count, '1')
})
test('a poll transmits only the log suffix, including after unicode, while a new view sees the whole log', async () => {
  const { id } = await create(db, 8, 4)
  await change(db, id, (s) => record(s, 'hello', 1, 'Ready 💧'))
  const a = await snapshot(db, id)
  await change(db, id, (s) => record(s, 'hello', 1, 'duplicate'))
  assert.equal(await snapshot(db, id, a.version, a.cursor), null)
  await change(db, id, (s) => record(s, 'tap', 4, 'Knock!'))
  const b = await snapshot(db, id, a.version, a.cursor)
  assert.deepEqual(
    b.logs.map((e) => e.note),
    ['Knock!'],
  )
  assert.equal((await snapshot(db, id)).cursor, b.cursor)
  assert.equal((await snapshot(db, id)).logs.length, 2)
})
test('D1 finish, replay and scheduled cleanup credit the A/B outcome only once', async () => {
  const { id } = await create(db, 8, 4)
  await change(db, id, (s) => {
    Object.assign(s, { phase: 'done', variant: 'spring', score: true })
    record(s, 'done', 1, 'done')
  })
  await change(db, id, (s) => record(s, 'other', 2, 'inspection'))
  const expected = { vacuum: { n: 0, success: 0 }, spring: { n: 1, success: 1 } }
  assert.deepEqual(await outcomes(db), expected)
  await db.prepare('UPDATE cycles SET expires = 0 WHERE id = ?').bind(id).run()
  await purge(db)
  await assert.rejects(snapshot(db, id), CycleExpired)
  assert.deepEqual(await outcomes(db), expected)
})
test('the D1 query plan stays indexed and one poll reads one row at 1,000 cycles', async (t) => {
  await db
    .prepare(
      `WITH RECURSIVE num(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM num WHERE n<1000)
      INSERT INTO cycles(id, data, expires) SELECT 'fixture-'||n, '{}', 2000000000000 FROM num`,
    )
    .run()
  const args = {
    head: ['fixture-1'],
    snapshot: ['fixture-1', 1, 0],
    update: ['fixture-1', 1, '{}', '', null],
    scores: [],
    purge: [1],
  }
  for (const [name, query] of Object.entries(sql)) {
    const stmt = db.prepare('EXPLAIN QUERY PLAN ' + query)
    const { results } = await (args[name].length ? stmt.bind(...args[name]) : stmt).all()
    const plan = results.map((r) => r.detail).join(' / ')
    t.diagnostic(name + ' ' + plan)
    assert.doesNotMatch(plan, /SCAN cycles|TEMP B-TREE/)
    if (name === 'purge') assert.match(plan, /cycles_expiry/)
    else if (name !== 'scores') assert.match(plan, /PRIMARY KEY/)
  }
  for (const version of [0, 1]) {
    const { meta } = await db.prepare(sql.snapshot).bind('fixture-1', version, 0).all()
    t.diagnostic('Snapshot v' + version + ' reads ' + meta.rows_read + ' and writes ' + meta.rows_written)
    assert.equal(meta.rows_read, 1)
    assert.equal(meta.rows_written, 0)
  }
  const { meta } = await db.prepare(sql.scores).all()
  t.diagnostic('Outcome rows read ' + meta.rows_read)
  assert.equal(meta.rows_read, 2)
})
