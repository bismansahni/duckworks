// The same bounds constrain typed input, the preview and every HTTP order.
export const limits = Object.freeze({ base: [2, 16], stages: [1, 12] })
export function valid(base, stages) {
  return Object.entries({ base, stages }).every(
    ([id, n]) => Number.isInteger(n) && n >= limits[id][0] && n <= limits[id][1],
  )
}
export function plan(base, stages) {
  if (!valid(base, stages)) throw new RangeError('Invalid machine settings')
  const total = BigInt(base) ** BigInt(stages)
  const waves = Math.min(6, stages)
  return {
    base,
    stages,
    total: String(total),
    // Four stations and, on larger orders, one extra job competing for a station.
    lots: Math.min(Number(total), total >= 64n ? 5 : 4),
    cuts: Array.from({ length: waves }, (_, i) => Math.ceil(((i + 1) * stages) / waves)),
    rig: scale(String(total)).name,
  }
}
export function scale(n) {
  if (n >= 1e12) return { name: 'Quantum lab', description: 'The ducks are smaller than the paperwork.' }
  if (n >= 1e9) return { name: 'Nano lab', description: 'The science team has taken over.' }
  if (n >= 1e6) return { name: 'Micro lab', description: 'We need a microscope for this batch.' }
  if (n >= 1000) return { name: 'Miniature line', description: 'Pocket ducks, packed by the crate.' }
  if (n >= 32) return { name: 'Freight dock', description: 'The ducks are ready for shipping.' }
  return { name: 'Toy workshop', description: 'One duck from every piece of rubber.' }
}

// The API owns both clocks. A reload must show the same queue and deadline.
export const warningMs = 5000
export const crewMs = 8000
export const overloaded = (s) => Boolean(s.turbo && !s.split && !s.fixed && s.jamAt)
