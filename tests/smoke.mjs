import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const devURL = 'http://127.0.0.1:' + (process.env.DUCKWORKS_DEV_PORT || 8298)
async function assertRun(id, status) {
  for (let i = 0; i < 24; i++) {
    const result = await fetch(devURL + '/v1/runs/' + id)
    if (result.ok) {
      const { data } = await result.json()
      if (data.status === status) return data
    }
    await sleep(440)
  }
  assert.fail('Run ' + id + ' did not reach ' + status)
}
const base = 'http://127.0.0.1:' + (process.env.PORT || 4130) + '/api/cycles'
async function call(url, body) {
  const response = await fetch(
    url,
    body
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  )
  const data = await response.json()
  if (!response.ok) throw Error(response.status + ' ' + data.message)
  return data
}
const auto = process.argv.includes('--auto')
const normal = process.argv.includes('--normal')
const prevent = process.argv.includes('--prevent')
const settings = auto
  ? { base: 2, stages: 1 }
  : {
      base: 16,
      stages: 4,
      edits: [
        { base: 10, stages: 4 },
        { base: 14, stages: 4 },
      ],
    }
const order = await call(base, settings)
const url = base + '/' + order.id
console.log('Starting', order.id)
if (!normal) await call(url + '/turbo', {})
if (prevent) {
  await sleep(1300)
  await call(url + '/split', {})
}
let version
for (let i = 0; i < 180; i++) {
  await sleep(360)
  const s = await call(url)
  if (s.version !== version)
    console.log(((Date.now() - s.started) / 1000).toFixed(1), s.phase, s.stage, s.count, s.logs.at(-1)?.note)
  version = s.version
  assert.notEqual(s.phase, 'failed')
  assert.equal(s.count, (BigInt(s.base) ** BigInt(s.stage)).toString())
  if (s.phase === 'jam') {
    assert.ok(!prevent && !normal)
    assert.equal(s.turbo, true)
    assert.equal(s.split, false)
    assert.ok(s.asked >= s.jamAt)
    if (!auto) await call(url + '/clear', {})
  }
  if (s.phase === 'done') {
    assert.equal(s.stage, settings.stages)
    if (normal || prevent) {
      assert.equal(s.fixed, undefined)
      assert.equal(s.asked, undefined)
      assert.equal(s.turbo, prevent)
    } else {
      assert.equal(s.fixed, auto ? 'crew' : 'player')
      assert.equal(s.score, !auto)
      assert.equal(s.turbo, false)
    }
    assert.equal(s.packed.length, prevent ? 2 : 1)
    if (!s.testing) await call(url + '/test', {})
    const run = (key) => s.logs.find((x) => x.key === key)?.run
    if (!run('rejected')) continue
    assert.deepEqual(
      [...new Set(s.logs.map((x) => x.day))].sort((a, b) => a - b),
      Array.from({ length: 12 }, (_, i) => i + 1),
    )
    await assertRun(run('settle'), 'Completed')
    if (!normal && !prevent) await assertRun(run('alarm'), auto ? 'Completed' : 'Cancelled')
    const rejection = await assertRun(run('rejected'), 'Failed')
    assert.equal(rejection.output.name, 'NonRetriableError')
    console.log('All 12 verified', s.count)
    process.exit(0)
  }
}
throw Error('Timed out')
