import test from 'node:test'
import assert from 'node:assert/strict'
import { plan, valid } from '../backend/plan.mjs'
import { pose } from '../src/line.js'
import { emptyCycle, act, advance, beginJam, clearJam, tryCut, finish } from '../backend/store.mjs'
test('Every setting has a bounded job count, matching 3D presses and exact output', () => {
  for (let stages = 1; stages <= 12; stages++)
    for (let base = 2; base <= 16; base++) {
      const s = emptyCycle(base, stages)
      const { lots, cuts, total } = plan(base, stages)
      assert.ok(lots >= 2 && lots <= 5 && cuts.length <= 6)
      const parts = [],
        targets = []
      pose()(
        0.1,
        { ...s, phase: 'setup' },
        { time: 0, squeak: 0 },
        (id, ...args) => {
          if (id === 'press') parts.push(args)
        },
        (id) => {
          if (id.startsWith('station')) targets.push(id)
        },
      )
      assert.equal(parts.length, stages)
      assert.equal(new Set(targets).size, stages)
      for (const cut of cuts) {
        assert.ok(cut > s.stage && cut - s.stage <= 2)
        advance(s, cut)
      }
      assert.equal(s.stage, stages)
      assert.equal(s.count, total)
      assert.equal(s.logs.length, stages)
    }
})
test('Out-of-range orders are rejected before planning or spawning work', () => {
  for (const values of [
    [1, 1],
    [16, 13],
    [1e9, 12],
    [16, 1e9],
    [17, 1],
    [Infinity, Infinity],
  ]) {
    assert.equal(valid(...values), false)
    assert.throws(() => plan(...values), RangeError)
    assert.throws(() => emptyCycle(...values), RangeError)
  }
})
test('A normal conveyor and two belts at double speed never jam', () => {
  for (const turbo of [false, true]) {
    const s = emptyCycle(2, 3)
    s.phase = 'running'
    if (turbo) {
      assert.equal(act(s, 'split', 0), 'engaged')
      assert.equal(act(s, 'turbo', 1), 'engaged')
    }
    assert.equal(beginJam(s, 'test', 100000), false)
    assert.equal(tryCut(s, 3, 'test', 100000), true)
    s.bays = 1
    s.packed = [{ slot: 0, size: '8' }]
    finish(s, 'test')
    assert.equal(s.phase, 'done')
    assert.equal(s.fixed, undefined)
    assert.equal(s.score, undefined)
  }
})
test('Adding a belt 1ms before the deadline prevents a jam and keeps Turbo on', () => {
  const s = emptyCycle(2, 3)
  assert.equal(act(s, 'turbo', 100), 'overload')
  assert.equal(s.jamAt, 5100)
  assert.equal(act(s, 'turbo', 400), undefined)
  assert.equal(beginJam(s, 'test', 5099), false)
  assert.equal(tryCut(s, 1, 'test', 5099), true)
  assert.equal(tryCut(s, 3, 'test', 5099), false)
  assert.equal(act(s, 'split', 5099), 'balanced')
  assert.equal(s.turbo, true)
  assert.equal(beginJam(s, 'test', 6000), false)
  assert.equal(tryCut(s, 3, 'test', 6000), true)
  assert.equal(s.count, '8')
})
test('A full belt holds the next cut until one repair restores normal speed', () => {
  for (const who of ['crew', 'player']) {
    const s = emptyCycle(2, 3)
    act(s, 'turbo', 0)
    assert.equal(tryCut(s, 1, 'test', 5000), false)
    assert.equal(act(s, 'split', 5000), undefined)
    assert.equal(beginJam(s, 'test', 5000), true)
    assert.equal(act(s, 'turbo', 5010), undefined)
    assert.equal(tryCut(s, 1, 'test', 5100), false)
    if (who === 'crew') assert.equal(clearJam(s, 'crew', 'test', 13000), true)
    else assert.equal(act(s, 'clear', 6500), 'cleared')
    assert.equal(s.fixed, who)
    assert.equal(clearJam(s, 'crew', 'test', 14000), false)
    assert.equal(s.turbo, false)
    assert.equal(act(s, 'turbo', 15100), undefined)
    assert.equal(tryCut(s, 3, 'test', 15100), true)
    assert.equal(s.count, '8')
  }
})
