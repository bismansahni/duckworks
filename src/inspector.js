import { scale } from '../backend/plan.mjs'
const $ = (id) => document.getElementById(id)
const days = [
  [
    'Durable steps',
    'Each press checkpoint saves its exact output. A retry starts at the last saved machine.',
  ],
  [
    'Fail fast',
    'The inspector rejects a repeat order with NonRetriableError. Test it once your order ships.',
  ],
  ['Invoke', 'The line calls an independent mould inspector and waits for an approved plan.'],
  ['Wait for event', 'Wait for the moulds, a safe belt and confirmation from each shipping bay.'],
  [
    'Sleep & cancel',
    'Every cut has a timed press cycle. A second belt cancels the jam timer. Clearing a jam cancels the crew’s trip.',
  ],
  ['Concurrency keys', 'Four casting slots per order keep another factory’s moulds out of your queue.'],
  ['Throttling', 'The loading dock accepts at most two new dispatches per second per order.'],
  ['Debounce', 'The last dial settings win after a one-second settling period.'],
  ['Fan-out', 'Two to five jobs reserve enough moulds for the entire order, including any remainder.'],
  ['Priority', 'The crowned mould gets a 60-second queue priority boost.'],
  ['Batching', 'Up to four casting slips land in one manifest update.'],
  [
    'Agent Evals',
    'Frank and Bob try different warning messages and tools. Inngest tracks whether each order ships without a crew visit.',
  ],
]
const rows = days.map(([title, description], i) => {
  const row = document.createElement('details')
  row.innerHTML =
    '<summary><b></b>' + title + '</summary><div>' + description + '</div><div class="log"></div>'
  $('rows').append(row)
  return row
})
const fmt = (n) => BigInt(n).toLocaleString('en-US')
const power = (n) =>
  String(n)
    .split('')
    .map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])
    .join('')
export function compact(n) {
  if (Number(n) < 1000000) return fmt(n)
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    compactDisplay: 'long',
    maximumSignificantDigits: 4,
  }).format(n)
}
let current,
  tab,
  rendered = 0
function node(tag, value, parent, cls = '') {
  const el = document.createElement(tag)
  el.textContent = value
  el.className = cls
  parent.append(el)
  return el
}
function ticket() {
  const s = current,
    view = $('receipt')
  view.replaceChildren()
  const stat = (name, value) => node('strong', value, node('p', name, view))
  if (s.phase === 'setup') {
    node('h3', 'One block of rubber', view)
    stat('Pieces per split', fmt(s.base))
    stat('Machines in a row', s.stages)
    node('p', 'Every machine splits each piece again. One final piece makes one duck.', view)
    return
  }
  const done = s.phase === 'done'
  node('h3', done ? 'Ducks shipped' : s.phase === 'shipping' ? 'Ducks packed' : 'Rubber pieces', view)
  node('div', fmt(s.count), view, 'exact' + (s.count.length > 18 ? ' big' : ''))
  stat('Calculation', fmt(s.base) + power(s.stage))
  stat('Machines', s.stage + ' / ' + s.stages)
  if (s.rig) stat('Workshop', s.rig)
  if (s.lots) stat('Mould batches', (s.slips?.length || 0) + ' / ' + s.lots)
  if (s.variant) stat('Supervisor', s.variant === 'spring' ? 'Bob · spring' : 'Frank · vacuum')
  if (s.jamAt && s.split && !s.fixed) stat('Jam prevented', 'Second belt')
  if (s.phase === 'jam') stat('Belt stopped', 'Turbo on one belt')
  if (s.bays) stat('Loading bays', s.bays)
  if (done) {
    node('p', scale(s.count).description, view)
    const chain = node('div', '1', view, 'chain')
    for (let i = 1; i <= s.stages; i++) node('span', '→ ' + fmt(BigInt(s.base) ** BigInt(i)), chain)
  }
  if (s.fixed) stat('Belt repaired by', s.fixed === 'player' ? 'You' : 'The crew')
  if (s.ended) stat('Production time', ((s.ended - s.started) / 1000).toFixed(1) + ' s')
  if (done) {
    const button = node('button', 'Copy exact number', view)
    button.id = 'copy'
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(s.count)
        button.textContent = 'Copied!'
      } catch {
        view.querySelector('.exact').textContent = s.count
        getSelection().selectAllChildren(view.querySelector('.exact'))
      }
    }
  }
}
export function inspect(next = 'trace') {
  tab = next
  $('receipt').hidden = tab !== 'receipt'
  $('trace').hidden = tab === 'receipt'
  $('traceTab').setAttribute('aria-pressed', tab === 'trace')
  $('receiptTab').setAttribute('aria-pressed', tab === 'receipt')
  if (tab === 'receipt') ticket()
  if (!$('inspector').open) $('inspector').showModal()
  $('inspector').scrollTop = 0
}
export function refresh(s) {
  const reset = current?.id !== s.id
  current = s
  const logs = s.logs || []
  const n = new Set(logs.map((x) => x.day)).size
  $('progress').textContent = $('liveCount').textContent = n + '/12'
  $('progress').classList.toggle('complete', n === 12)
  if (reset) rendered = 0
  for (const [i, row] of rows.entries()) {
    if (reset) row.open = false
    const bucket = row.querySelector('.log')
    if (rendered === 0) bucket.replaceChildren()
    for (const entry of logs.slice(rendered).filter((x) => x.day === i + 1)) {
      node('p', entry.note, bucket)
      node(
        'code',
        '+' +
          Math.max(0, (entry.at - s.started) / 1000).toFixed(1) +
          's' +
          (entry.run ? ' · ' + entry.run : ''),
        bucket,
      )
    }
    row.classList.toggle('checked', !!bucket.childElementCount)
    row.querySelector('b').textContent = bucket.childElementCount ? '✓' : i + 1
  }
  rendered = logs.length
  $('reject').hidden = s.phase !== 'done' || s.testing
  if ($('inspector').open && tab === 'receipt') ticket()
}
$('workflow').onclick = $('traceTab').onclick = () => inspect()
$('receiptTab').onclick = $('answer').onclick = () => inspect('receipt')
$('close').onclick = () => $('inspector').close()
$('inspector').onclick = (e) => {
  if (e.target !== $('inspector')) return
  const r = e.target.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close()
}
