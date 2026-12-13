// The pointer follows the real control (including the duck in 3D).
const $ = (id) => document.getElementById(id)
export const memory = {
  get(key) {
    try {
      return localStorage.getItem('duckworks.' + key)
    } catch {
      return null
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('duckworks.' + key, value)
    } catch {}
  },
}
const steps = {
  setup: [
    ['multipliers', 'How many pieces should each cut make?'],
    ['machines', 'Add a machine to split them all again.'],
    ['start', 'Ready? Start your factory.'],
  ],
  play: [
    ['turbo', 'Turbo doubles the speed. You’ll need two belts.'],
    ['split', 'Two belts can handle Turbo and ship faster.'],
    ['crown', 'Tap the crown to see the workflow.'],
  ],
  done: [['answer', 'Tap your total for the receipt.']],
}
let mode,
  index = 0,
  target,
  paused = false,
  enabled = false
const hint = $('hint')
function place() {
  if (hint.hidden || !target) return
  const b = target.getBoundingClientRect(),
    p = hint.parentElement.getBoundingClientRect()
  const center = b.left + b.width / 2 - p.left
  const width = hint.offsetWidth
  const x = Math.max(width / 2 + 10, Math.min(p.width - width / 2 - 10, center))
  const right = target.id === 'crown' && p.width - b.right + p.left > width + 30 && b.top - p.top < 190
  hint.classList.toggle('beside', right)
  if (right) {
    hint.classList.remove('below')
    hint.style.left = b.right - p.left + 18 + width / 2 + 'px'
    hint.style.top = b.top - p.top + b.height / 2 + 'px'
    return
  }
  const below = (target.id === 'crown' && b.top - p.top < 190) || b.top - p.top < hint.offsetHeight + 26
  let y = below ? b.bottom - p.top + 17 : b.top - p.top - 18
  if (target.id === 'start' && p.width <= 735 && p.height > 490)
    y = $('dock').getBoundingClientRect().top - p.top - 12
  hint.classList.toggle('below', below)
  hint.style.setProperty('--tip', Math.min(width - 22, Math.max(22, width / 2 + center - x)) + 'px')
  hint.style.left = x + 'px'
  hint.style.top = y + 'px'
}
function show() {
  target?.classList.remove('guided')
  target = null
  hint.hidden = true
  if (!enabled || paused || !mode) return
  const step = steps[mode]?.[index]
  if (!step) {
    if (mode === 'done') stop()
    return
  }
  const [id, tip] = step
  if ($(id).disabled) {
    index++
    show()
    return
  }
  target = $(id)
  target.classList.add('guided')
  $('instruction').textContent = tip
  hint.hidden = false
  $('next').hidden = mode === 'done' || (mode === 'setup' && index === 2)
  place()
}
function stop() {
  enabled = false
  memory.set('rubber-tour', 'seen')
  show()
}
export function teach(phase) {
  const next = phase === 'setup' ? 'setup' : phase === 'done' ? 'done' : phase === 'failed' ? null : 'play'
  const wait = phase === 'jam' || phase === 'warning' || phase === 'shipping'
  if (mode === 'done' && next === 'setup') stop()
  if (mode !== next || wait !== paused) {
    if (mode !== next) {
      mode = next
      index = 0
    }
    paused = wait
    show()
  }
}
export function used(id) {
  if (!enabled) return
  if (id === 'machines' && mode === 'setup' && index < 2) {
    index = 2
    show()
  } else if (target?.id === id) {
    index++
    show()
  }
}
export const touring = (id) => target?.id === id
export function track(id) {
  if (touring(id)) place()
}
$('help').onclick = () => {
  if (mode === 'setup') return welcome()
  enabled = true
  index = 0
  show()
}
$('next').onclick = () => {
  index++
  show()
}
$('skip').onclick = stop
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('inspector').open && !hint.hidden) stop()
})
addEventListener('resize', place)
document.fonts.ready.then(place)
new ResizeObserver(place).observe($('dock'))

export function welcome() {
  stop()
  $('intro').hidden = false
  $('setup').hidden = true
  $('diagram').hidden = true
  document.querySelector('main').setAttribute('data-intro', '')
}
function begin(guide) {
  $('intro').hidden = true
  $('setup').hidden = false
  $('diagram').hidden = false
  document.querySelector('main').removeAttribute('data-intro')
  index = 0
  enabled = guide
  show()
}
$('learn').onclick = () => begin(true)
$('free').onclick = () => begin(false)
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('intro').hidden && !$('inspector').open) begin(false)
})
