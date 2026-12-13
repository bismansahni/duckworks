import { overloaded, warningMs, crewMs } from '../backend/plan.mjs'
// Both renderers follow the same small set of moving parts. Counts come from
// the workflow. The belt samples material instead of allocating one toy per unit.
export function view(w, h, s) {
  const two = s.stages > 6 && !['shipping', 'done'].includes(s.phase)
  const playing = !['setup', 'done', 'failed'].includes(s.phase)
  const span = Math.max(w < 736 ? 15.25 : 17.5, ((two ? 11.7 : 10.55) * w) / h)
  const portrait = w < 736 ? clamp((h / w - 1) * 1.6) : 0
  const y = (two ? 2.05 : playing ? 2.69 : 2.72) + (playing ? 0.18 : 1.04) * portrait
  return { span, y }
}
const clamp = (n) => Math.max(0, Math.min(1, n))
const wave = Math.sin
export function pose() {
  let t = 0,
    belt = 0,
    truck = 0,
    bounce = 0,
    lastN = 0,
    lastStage = -1,
    travel = 0
  return function update(dt, s, fx, put, hit) {
    const { phase, base, stages } = s
    const idle = phase === 'setup',
      jam = phase === 'jam'
    const load = overloaded(s) ? clamp(1 - (s.jamAt - fx.time) / warningMs) : 0
    const stalled = jam || load === 1
    const packed = phase === 'shipping' || phase === 'done'
    const two = stages > 6 && !packed
    const playing = !idle && phase !== 'done' && phase !== 'failed'
    const busy = playing && !stalled && !packed
    const pieces = Number(s.count)
    const target = base ** stages
    const level = idle ? target : pieces
    const turbo = busy && s.turbo
    const repairAge = (fx.time - s.clearedAt) / 1000
    const repaired = repairAge >= 0 && repairAge < 1.65
    const blink = fx.squeak
    if (lastN !== stages) {
      lastN = stages
      bounce = 1
    }
    bounce = Math.max(0, bounce - dt * 3.4)
    t += dt
    if (busy) belt += dt * (turbo ? 2.85 : 1.12)
    const bob = wave(t * 2.13)
    put('shop', 0, 0, 0, 1)
    put(
      'needle',
      0.921,
      1.906,
      0.773,
      1,
      0,
      stalled ? -1.78 : turbo ? -1.04 - 0.65 * load : 0.6 + wave(t * 3) * 0.12,
    )
    put('roller', (belt % 0.308) - 0.154, 0.958, 1.478, 1)
    for (let i = 0; i < 12; i++) {
      const k = ((i % 6) + t * 0.574 + belt * 1.18) % 6
      put(
        'puff',
        (i < 6 ? -4.21 : -5.371) - k * 0.153,
        (i < 6 ? 5.14 : 4.06) + k * 0.296,
        i < 6 ? -1.59 : -1.01,
        (0.335 + (turbo ? 0.145 : 0)) * wave((k * Math.PI) / 6),
      )
    }
    if (level >= 1e12) put('orbit', -1.39, 5.144, -1, 1.124, 0.5 * t, t * 0.26)
    put(
      'royal',
      -1.403,
      3.737 + 0.045 * bob + 0.38 * blink,
      -0.695,
      2.154,
      0.83 + 0.11 * bob,
      -0.05 * bob + blink * 0.17,
    )
    hit('crown', -1.403, 5.17, -0.69)
    put('reader', -5.435, 0.034, 1.88, 1, 0, 0.04 * bob)
    put(level >= 1e9 ? 'scientist' : 'mechanic', 5.84, 0.03, 1.83, 1, -0.76, 0.041 * wave(2 * t))
    if (level >= 1000) {
      if (level >= 1e6) put('scope', 4.72, 2.64, -0.75, 0.91)
      else put('lens', 4.76, 2.64, -0.75, 0.95, 0, 0.121 * bob)
      if (level >= 1e9) put('scientist', 2.215, 2.684, -0.12, 1, 0, 0.062 * bob)
    }
    if (packed) {
      const n = Math.min(12, pieces)
      const size = n <= 8 ? 0.95 : 0.705
      for (let i = 0; i < n; i++) {
        const x = 0.15 + (i - (n - 1) * 0.5) * Math.min(1.34, 9.65 / n)
        put(
          i % 3 ? 'duck' : 'front',
          x,
          1.016 + 0.091 * Math.abs(wave(t * 4 + i)),
          1.465,
          size,
          i % 3 ? 1.1 : 0.22,
          0.078 * wave(t * 4 + i),
        )
      }
      truck = clamp(truck + 0.92 * dt)
      if (pieces > 12) put(pieces < 1000 ? 'lorry' : 'ship', -10.6 + truck * 6.9, -0.172, 4.002, 1)
    } else {
      truck = 0
      const worker = fx.stage ?? s.stage
      const live = busy && s.ready
      if (worker !== lastStage || idle) {
        lastStage = worker
        travel = 0
      }
      if (busy) travel = clamp(travel + dt * (turbo ? 1.82 : 1.08))
      for (let row = 0; row <= (two ? 1 : 0); row++) {
        const n = Math.min(6, stages - row * 6)
        const floor = row ? 0.013 : 1.018
        const z = row ? 4.237 : 1.478
        const size = n >= 5 ? 0.88 : 1.015
        const direction = row ? -1 : 1,
          start = row ? 0.841 : 0.16
        const space = 8.4 / n
        if (row) put('apron', start, -0.08, z, 1)
        const pos = (i) => start + direction * ((i + 0.5) * space - 4.2)
        // The original rubber block and a sample of the smaller pieces.
        if (idle || worker === row * 6) {
          const input = start - direction * 4.23
          const feed = idle ? 0 : travel * (s.ready ? 0.87 : 0.44)
          put(
            'block',
            input + (pos(0) - input) * feed,
            floor,
            z,
            (row ? 0.364 : 0.658) + 0.021 * bob - 0.18 * feed,
          )
        }
        for (let j = 0; j < n; j++) {
          const i = j + 1 + 6 * row
          const active = worker + 1 === i && !idle
          const lift = i === stages ? Math.sin(Math.PI * bounce) * 0.379 : 0
          const x = pos(j)
          const plunge = live && active ? 0.289 * Math.abs(wave(belt * 3.6)) : 0
          put('blade', x, floor + lift + (0.537 - plunge) * size, z, size)
          put(active ? 'active' : 'press', x, floor + lift, z, size)
          hit('station' + i, x, floor + lift + size, z + size * 0.726)
          if (i === stages && idle) {
            put('duck', start + direction * 4.241, floor, z, 0.694, direction === 1 ? 1.1 : -0.69)
          } else if ((i === worker && (j < n - 1 || i === stages)) || (idle && n <= 4)) {
            const width = j < n - 1 ? space : space / 2
            const fraction = idle ? 0.5 : 0.17 + travel * 0.623
            const k = Math.min(base ** i, width > 1.9 ? 4 : 2)
            // Separate the new blocks as they leave the ram, then feed the next.
            const piece = Math.min(0.43, width * 0.212, 1.115 / Math.sqrt(k))
            for (let a = 0; a < k; a++) {
              const along = ((a % 2) - 0.5) * piece * 1.16
              const depth = k <= 2 ? 0 : (Math.floor(a / 2) - 0.5) * piece * 1.09
              put('block', x + direction * (width * fraction + along), floor, z + depth, piece)
            }
          }
        }
      }
    }
    const water = two ? 5.89 : 3.804
    if (s.split && phase !== 'done') {
      put('bridge', 0.892, -0.226, water, 1)
      for (let i = 0; i < 6; i++)
        put(
          packed ? 'crate' : 'block',
          -3.28 + ((i * 1.66 + belt * 0.96) % 9.8),
          -0.159,
          water,
          packed ? 0.653 : 0.426,
        )
    }
    // Queue the rubber in front of the numbered presses. As the second
    // conveyor opens, the excess feeds down to the moving lower belt.
    const drained = s.splitAt && s.jamAt && !s.fixed ? clamp((fx.time - s.splitAt) / 780) : 1
    const fill = drained < 1 ? clamp(1 - (s.jamAt - s.splitAt) / warningMs) : load
    const spot = two ? 1.13 : 1.49
    const vac = s.variant !== 'spring'
    const release = repaired ? clamp(repairAge) : 0
    if (!packed && (fill > 0 || repaired)) {
      const amount = repaired ? 10 : Math.ceil(10 * fill)
      for (let i = 0; i < amount; i++) {
        const row = i < 4 ? 0 : i < 7 ? 1 : i < 9 ? 2 : 3
        const slide = stalled || repaired || drained < 1 ? 0 : 1 - clamp((fill * 10 - i) * 1.2)
        const dx = (i - [1.5, 5, 7.5, 9][row]) * 0.443 - slide * (two ? -1.6 : 1.6)
        const x = spot + dx + (drained < 1 ? drained * 1.754 : 0)
        const y = (two ? 0.11 : 1.01) + row * 0.405
        const z = water - (two ? 1.24 : 1.835)
        const divert = drained < 1 ? drained : 0
        put(
          'block',
          x + release * (vac ? 1 : dx * 3),
          y + (vac ? 0 : 4.3 * release * (1.45 - release)) - divert * (y + 0.13),
          z + divert * (water - z),
          0.46 * (1 - release) * (1 - divert),
          0.125 * i,
          stalled ? 0 : 0.07 * wave(12 * t + i) + 5 * release,
        )
      }
    }
    if (jam || repaired) {
      const v = jam ? 0 : clamp(repairAge)
      const arrived = clamp((fx.time - (s.asked || fx.time)) / crewMs)
      const reach = jam ? arrived : clamp((s.clearedAt - s.asked) / crewMs)
      const x = -8.85 + reach * 6.41 + (repaired ? 8 * repairAge : 0)
      const y = -0.014
      if (!packed) put('van', x, y, water, 0.946, 0, 0.02 * wave(10 * t))
      const walk = clamp((reach - 0.68) * 3.125)
      if (!packed) {
        put(
          vac ? 'frank' : 'bob',
          spot + 2.314 - walk * 1.367 + v * 1.3,
          y + 0.142 * Math.abs(wave(t * 9)),
          water,
          1.186,
          0,
          0.115 * wave(9 * t),
        )
        put(vac ? 'vacuum' : 'spring', spot - 0.286, y, water, 1.039, 0, v * 0.296)
      }
    }
  }
}
