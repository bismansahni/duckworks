import './style.css'
import {
  createIcons,
  Workflow,
  VolumeX,
  Volume2,
  CircleHelp,
  Minus,
  Plus,
  Play,
  Split,
  Zap,
  Wind,
  RotateCcw,
  ArrowRight,
  X,
  ArrowUpRight,
  ArrowUpFromLine,
} from 'lucide'
import { inspect, refresh, compact } from './inspector'
import { limits, scale, warningMs, crewMs, overloaded } from '../backend/plan.mjs'
import { welcome, memory, teach, used, track } from './tour'
const $ = (id) => document.getElementById(id)
const main = document.querySelector('main')
const icons = {
  Workflow,
  VolumeX,
  Volume2,
  CircleHelp,
  Minus,
  Plus,
  Play,
  Split,
  Zap,
  Wind,
  RotateCcw,
  ArrowRight,
  X,
  ArrowUpRight,
  ArrowUpFromLine,
}
const icon = (name) => '<i data-lucide="' + name + '"></i>'
const drawIcons = () => createIcons({ icons })
let muted = memory.get('sound') !== 'on',
  audio
function soundDisplay() {
  const label = muted ? 'Turn sound on' : 'Mute sound'
  $('sound').setAttribute('aria-label', label)
  $('sound').title = label
  $('sound').innerHTML = icon(muted ? 'volume-x' : 'volume-2')
  drawIcons()
}
function unlock() {
  if (muted || !window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') audio.resume().catch(() => {})
}
function tone(start = 440, end = 680, at = 0, duration = 0.13, type = 'sine') {
  if (!audio || muted) return
  const t = audio.currentTime + at
  const osc = audio.createOscillator(),
    gain = audio.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(start, t)
  osc.frequency.exponentialRampToValueAtTime(end, t + duration)
  gain.gain.setValueAtTime(0.002, t)
  gain.gain.linearRampToValueAtTime(0.094, t + 0.013)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  osc.connect(gain).connect(audio.destination)
  osc.start(t)
  osc.stop(t + duration)
}
function quack() {
  tone(755, 579, 0, 0.196, 'triangle')
  tone(931, 638, 0.142, 0.162, 'triangle')
}
$('sound').onclick = () => {
  muted = !muted
  memory.set('sound', muted ? 'off' : 'on')
  soundDisplay()
  unlock()
  quack()
}
soundDisplay()
document.addEventListener('pointerdown', unlock)
let state,
  edits = [],
  pollTimer,
  toastTimer,
  elapsedOffset = 0
const fx = { squeak: 0 }
const defaults = () => ({
  phase: 'setup',
  base: Number($('base').value) || 2,
  stages: Number($('stages').value) || 3,
  count: '1',
  stage: 0,
  logs: [],
})

for (let i = 1; i <= limits.stages[1]; i++) {
  const badge = document.createElement('span')
  badge.id = 'station' + i
  badge.textContent = i
  badge.hidden = true
  $('stations').append(badge)
}
function diagram() {
  const { base, stages } = state
  const total = String(BigInt(base) ** BigInt(stages))
  $('diagram').innerHTML =
    '<img src="/parts/block.webp" alt="">1 rubber block' +
    icon('arrow-right') +
    '<strong>' +
    compact(total) +
    ' ducks</strong>'
  $('diagram').title = BigInt(total).toLocaleString('en-US') + ' ducks · ' + scale(total).name
  drawIcons()
  theme(total)
}
function theme(total) {
  main.dataset.lab = total >= 1e12 ? 'quantum' : total >= 1e9 ? 'nano' : total >= 1e6 ? 'micro' : ''
}
const valid = (id) =>
  /^\d+$/.test($(id).value) && Number($(id).value) >= limits[id][0] && Number($(id).value) <= limits[id][1]
const inflight = new Set()
function toast(str, ms = 2450) {
  clearTimeout(toastTimer)
  $('notice').textContent = str
  $('notice').hidden = false
  toastTimer = setTimeout(() => ($('notice').hidden = true), ms)
}
function settings(id, notify = true) {
  const input = $(id),
    n = Number(input.value)
  input.classList.toggle('long', input.value.length > 3)
  const buttons = input.parentElement.querySelectorAll('button')
  const [min, max] = limits[id]
  buttons[0].disabled = n <= min && valid(id)
  buttons[1].disabled = n >= max && valid(id)
  input.setAttribute('aria-invalid', String(!valid(id)))
  const bad = Object.keys(limits).find((k) => !valid(k))
  $('start').disabled = !!bad
  if (bad) {
    $('diagram').textContent = bad === 'base' ? 'Choose 2–16 pieces per split' : 'Choose 1–12 machines'
    $('diagram').removeAttribute('title')
    if (valid(id)) state[id] = n
    return
  }
  if (notify) {
    edits.push({ base: state.base, stages: state.stages })
    edits = edits.slice(-3)
    fx.squeak = 0.47
    tone(420 + (n % 9) * 26, 750)
  }
  state[id] = n
  diagram()
  refresh(state)
}
for (const id of Object.keys(limits)) {
  const input = $(id)
  input.onfocus = () => input.select()
  input.oninput = () => {
    input.value = input.value.trim().replace(/^(\d{1,3}(,\d{3})+)$/, (value) => value.replaceAll(',', ''))
    settings(id)
  }
  const commit = () => {
    if (valid(id)) {
      input.value = String(Number(input.value))
      used(id === 'base' ? 'multipliers' : 'machines')
    }
  }
  input.onchange = commit
  function increment(d) {
    input.value = String(
      Math.min(limits[id][1], Math.max(limits[id][0], (valid(id) ? Number(input.value) : state[id]) + d)),
    )
    settings(id)
    commit()
  }
  input.onkeydown = (e) => {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      increment(e.key === 'ArrowUp' ? 1 : -1)
    }
  }
  for (const btn of input.parentElement.querySelectorAll('button'))
    btn.onclick = () => increment(Number(btn.dataset.change))
}
// Use the actual casting milestones to give immediate progress before the
// first press closes, even when a cloud job has to queue.
function production(s) {
  const cast = s.logs.filter((l) => l.key.startsWith('lot-')).length
  const ready = s.ready
  const warmup = ready
    ? 1
    : cast
      ? 0.32 + (cast / (s.lots || 4)) * 0.62
      : s.logs.some((l) => l.key === 'guard')
        ? 0.27
        : s.controller
          ? 0.16
          : 0.04
  const pass =
    s.stage === 0 && !ready
      ? cast
        ? 'Moulds ' + cast + ' of ' + (s.lots || 4)
        : s.controller
          ? 'Warming up…'
          : 'Starting…'
      : 'Machine ' + Math.min(s.stage + 1, s.stages) + ' of ' + s.stages
  const completed = s.stage / s.stages
  const progress = (warmup + completed * Math.min(6, s.stages)) / (Math.min(6, s.stages) + 1.25)
  return { label: phases[s.phase] || pass, progress: s.phase === 'shipping' ? 97 : progress * 100 }
}
// A short flock flies out of the machine on delivery. Never allocate an
// element per duck on a large order.
function celebrate(s) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || Number(s.count) < 32) return
  const n = Math.min(38, Number(s.count), 6 + s.count.length * 4)
  const container = $('world')
  for (let i = 0; i < n; i++) {
    const bird = new Image()
    bird.src = i % 3 ? '/parts/duck.webp' : '/parts/front.webp'
    bird.className = 'flying'
    bird.alt = ''
    const side = i % 2 ? 1 : -1
    const size = Math.min(72, innerWidth * 0.087) * (0.66 + 0.5 * Math.random())
    bird.width = size
    const length = (0.17 + Math.random() * 0.44) * container.clientWidth
    const height = (0.32 + Math.random() * 0.47) * container.clientHeight
    container.append(bird)
    const frames = Array.from({ length: 28 }, (_, j) => {
      const t = j / 27
      const x = length * t * side
      const y = -4 * height * t * (1 - t) + t * t * container.clientHeight * 0.43
      return {
        transform:
          'translate(' +
          x +
          'px,' +
          y +
          'px) scaleX(' +
          side +
          ') rotate(' +
          (t * 300 - 45) +
          'deg) scale(' +
          Math.min(1, t * 7) +
          ')',
        opacity: Math.min(1, 5 - 5 * t),
      }
    })
    const flight = bird.animate(frames, { duration: 1200 + Math.random() * 730, delay: i * 29, fill: 'both' })
    flight.onfinish = () => bird.remove()
  }
}
const phases = {
  starting: 'Starting…',
  shipping: 'Shipping…',
  jam: 'Belt jam',
  failed: 'Line stopped',
}
function reset() {
  clearTimeout(pollTimer)
  document.querySelectorAll('.flying').forEach((b) => b.remove())
  state = defaults()
  edits = []
  memory.set('active', '')
  settings('base', false)
  settings('stages', false)
  render()
}
function render(old = {}) {
  const s = state,
    phase = s.phase,
    setup = phase === 'setup',
    done = phase === 'done',
    failed = phase === 'failed',
    jam = phase === 'jam',
    warning = !jam && overloaded(s) && (phase === 'starting' || phase === 'running')
  const playing = !setup && !done && !failed
  $('diagram').hidden = !setup
  main.toggleAttribute('data-playing', playing)
  main.toggleAttribute('data-ended', done || failed)
  if (!setup) theme(s.count)
  $('status').hidden = !playing
  $('actions').hidden = !playing || jam
  $('warning').hidden = !warning
  main.toggleAttribute('data-warning', warning)
  main.toggleAttribute('data-jam', jam)
  $('setup').hidden = !setup
  $('finish').hidden = !done && !failed
  $('crown').hidden = jam
  $('repair').hidden = !jam
  const { label, progress } = production(s)
  $('meter').textContent = jam ? 'Belt stopped' : warning ? 'Belt filling up' : label
  $('count').textContent =
    phase === 'shipping'
      ? compact(s.count) + ' ducks'
      : s.count === '1'
        ? '1 rubber block'
        : compact(s.count) + ' pieces'
  if (warning || jam) $('count').textContent = jam ? 'Overloaded' : 'Turbo ×2'
  $('count').title = warning || jam ? 'One belt at double speed' : BigInt(s.count).toLocaleString('en-US')
  if (phase === 'running' && !warning && s.stage - old.stage === 2) {
    fx.interim = { id: s.id, stage: s.stage - 1, until: performance.now() + 520 }
    const pieces = String(BigInt(s.count) / BigInt(s.base))
    $('count').textContent = compact(pieces) + ' pieces'
    $('meter').textContent = 'Machine ' + (s.stage - 1) + ' of ' + s.stages
    setTimeout(() => {
      if (state === s) render(s)
    }, 540)
  }
  $('track').firstElementChild.style.width = (jam ? 100 : progress) + '%'
  for (const key of ['turbo', 'split']) {
    $(key).setAttribute('aria-pressed', !!s[key])
    $(key).disabled =
      !!s[key] || phase === 'shipping' || s.stage === s.stages || jam || (key === 'turbo' && !!s.fixed)
  }
  $('turbo').querySelector('small').textContent = s.fixed
    ? 'Off after jam'
    : s.turbo
      ? '2× active'
      : '2× speed'
  const splitLabel = $('split').querySelector('span')
  const splitTitle = s.split ? '2 belts' : 'Add belt'
  const splitHelp = s.split
    ? s.turbo
      ? 'Turbo safe'
      : 'Load shared'
    : warning
      ? s.cue || 'Prevent jam'
      : s.fixed
        ? 'Ship faster'
        : 'Prevent jams'
  splitLabel.firstChild.textContent = splitTitle
  splitLabel.querySelector('small').textContent = splitHelp
  if (warning || jam) {
    clearTimeout(toastTimer)
    $('notice').hidden = true
    if ($('inspector').open && (jam || !overloaded(old))) $('inspector').close()
    remaining()
  }
  if (warning && !overloaded(old)) {
    $('sr').textContent =
      'One belt cannot keep up with Turbo. Add a belt within five seconds to prevent a jam.'
    $('split').focus({ preventScroll: true })
  }
  if (s.split && !old.split && s.phase !== 'shipping' && !done) {
    toast(s.turbo ? 'Two belts can keep up with Turbo!' : 'Second belt open · two loading bays', 1800)
  }
  if (jam && old.phase !== phase) {
    $('clear').innerHTML = icon(s.variant === 'spring' ? 'arrow-up-from-line' : 'wind') + 'Clear the belt'
    drawIcons()
    $('sr').textContent = 'Belt jam! Turbo was too fast for one belt. Clear the belt or wait for the crew.'
    tone(500, 250, 0, 0.37, 'triangle')
    tone(500, 250, 0.4, 0.37, 'triangle')
    $('clear').focus({ preventScroll: true })
  }
  if (s.fixed && !old.fixed && !done) {
    toast(
      s.fixed === 'player' ? 'Belt cleared · Back to normal speed' : 'Crew cleared the belt · Normal speed',
      2250,
    )
    tone(410, 1400)
  }
  if (old.stage !== s.stage && s.stage && !warning && !jam) {
    fx.squeak = 1
    tone(381, 570, 0.02)
    $('sr').textContent = $('count').textContent
  }
  if (done || failed) {
    memory.set('active', '')
    $('answer').innerHTML = failed ? 'Line stopped' : compact(s.count) + ' ducks' + icon('arrow-up-right')
    $('answer').disabled = failed
    $('recap').textContent = failed
      ? 'Try a new order.'
      : '1 block · ' + s.stages + (s.stages === 1 ? ' machine' : ' machines') + ' · ×' + s.base + ' each'
    drawIcons()
    if (old.phase !== phase) {
      $('sr').textContent = $('answer').textContent
      if (done) celebrate(s)
      if (done) [523, 659, 784, 1046].forEach((v, i) => tone(v, v, i * 0.109, 0.356, 'triangle'))
    }
  }
  refresh(s)
  teach(warning ? 'warning' : phase)
}
function sync(data) {
  if (!data || data.id !== state.id || data.version <= state.version) return
  const old = state
  if (data.offset && old.cursor !== data.offset) return
  if (data.serverTime) elapsedOffset = Date.now() - data.serverTime
  state = { ...data, logs: data.offset ? old.logs.concat(data.logs) : data.logs }
  render(old)
}
async function api(path, body, headers = {}) {
  const response = await fetch('/api/cycles' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : headers,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(12500),
  })
  if (response.status === 204) return
  const data = await response.json().catch(() => ({}))
  if (!response.ok)
    throw Object.assign(Error(data.message || 'Factory unavailable. Try again.'), { status: response.status })
  return data
}
let failures = 0
async function poll() {
  const s = state
  if (!s.id) return
  try {
    sync(
      await api('/' + s.id, null, {
        'X-Cycle-Version': String(s.version),
        'X-Trace-Offset': String(s.cursor),
      }),
    )
    failures = 0
  } catch (e) {
    if (s.id !== state.id) return
    if (e.status === 404) {
      reset()
      toast('This order has expired.')
      return
    }
    if (++failures === 3) toast('Reconnecting to the factory…')
  }
  if (state.id !== s.id || state.phase === 'failed') return
  if (state.phase === 'done' && (!state.testing || state.logs.some((l) => l.key === 'rejected'))) return
  if (Date.now() - elapsedOffset - state.started > 150000) {
    state.phase = 'failed'
    render()
    return
  }
  schedule(document.hidden ? 2200 : failures ? 1350 : state.phase === 'jam' ? 500 : 390)
}
function schedule(ms) {
  clearTimeout(pollTimer)
  pollTimer = setTimeout(poll, ms)
}
const queued = new Set()
function accept(order) {
  const old = state
  elapsedOffset = Date.now() - order.serverTime
  if (!Number.isFinite(elapsedOffset)) elapsedOffset = 0
  state = order
  $('base').value = String(order.base)
  $('stages').value = String(order.stages)
  memory.set('active', order.id)
  render(old)
  schedule(250)
  for (const action of queued) act(action)
  queued.clear()
}
$('setup').onsubmit = async (e) => {
  e.preventDefault()
  if (state.phase !== 'setup') return
  for (const id of Object.keys(limits))
    if (!valid(id)) {
      $(id).focus()
      toast(id === 'base' ? 'Enter 2 to 16 pieces.' : 'Enter 1 to 12 machines.')
      return
    }
  unlock()
  quack()
  fx.squeak = 1
  const { base, stages } = state
  state = { ...state, phase: 'starting' }
  render()
  try {
    const order = await api('', { base, stages, edits })
    accept(order)
  } catch (e) {
    queued.clear()
    reset()
    toast(e.message)
  }
}
async function act(action) {
  if (!state.id) {
    if (state.phase === 'starting') queued.add(action)
    return
  }
  const id = state.id
  if (inflight.has(id + action)) return
  inflight.add(id + action)
  try {
    sync(await api('/' + id + '/' + action, {}))
    if (action === 'test') schedule(350)
  } catch (e) {
    if (e.status !== 409) toast('Connection interrupted. Try again.')
    if (state.id === id) schedule(0)
  } finally {
    inflight.delete(id + action)
  }
}
$('reject').onclick = () => act('test')
for (const action of ['turbo', 'split', 'clear'])
  $(action).onclick = () => {
    if (inflight.has(state.id + action)) return
    used(action)
    fx.squeak = 0.754
    tone(220, action === 'turbo' ? 1290 : 775, 0, 0.3, 'triangle')
    if (action === 'clear') {
      $('clear').disabled = true
      $('clear').textContent = 'Clearing…'
      act(action).finally(() => {
        $('clear').disabled = false
        $('clear').textContent = 'Clear the belt'
      })
    } else act(action)
  }
$('crown').onclick = () => {
  quack()
  fx.squeak = 1
  used('crown')
  inspect()
}
$('again').onclick = () => {
  reset()
  $('start').focus({ preventScroll: true })
}
function remaining() {
  const now = Date.now() - elapsedOffset
  if (state.phase === 'jam') {
    const seconds = Math.ceil((state.asked + crewMs - now) / 1000)
    $('crew').textContent =
      seconds > 0 ? 'Crew arrives in ' + seconds + 's' : 'Crew on site · clearing the belt…'
  } else if (!$('warning').hidden && overloaded(state)) {
    const left = Math.max(0, Math.min(warningMs, state.jamAt - now))
    $('track').firstElementChild.style.width = 100 - (left / warningMs) * 100 + '%'
    $('seconds').textContent = left ? Math.ceil(left / 1000) + 's' : '!'
    $('seconds').style.setProperty('--left', (left / warningMs) * 360 + 'deg')
    $('split').disabled = !left
    if (!left) {
      $('warning').querySelector('b').textContent = 'The belt is full!'
      $('warning').querySelector('p').textContent = 'Stopping the machines…'
    } else if ($('warning').querySelector('b').textContent !== 'One belt can’t keep up!') {
      $('warning').querySelector('b').textContent = 'One belt can’t keep up!'
      $('warning').querySelector('p').textContent = 'Add a belt to prevent a jam.'
    }
  }
}
setInterval(remaining, 100)
const previous = memory.get('active')
state = defaults()
settings('base', false)
settings('stages', false)
render()
if (!previous && !memory.get('rubber-tour')) welcome()
if (previous) {
  $('start').disabled = true
  api('/' + previous)
    .then(accept)
    .catch(() => {
      memory.set('active', '')
      if (!memory.get('rubber-tour')) welcome()
    })
    .finally(() => ($('start').disabled = false))
}

const canvas = document.querySelector('canvas')
function move(id, x, y, size) {
  const style = $(id).style
  style.left = x + 'px'
  style.top = y + 'px'
  if (id.startsWith('station')) {
    $(id).hidden = false
    style.fontSize = Math.max(10, Math.min(16, size * 0.122)) + 'px'
    $(id).classList.toggle('stamped', Number(id.slice(7)) <= fx.stage)
    return
  }
  style.setProperty('--size', size * 1.41 + 'px')
  track(id)
}
function frame(dt) {
  fx.squeak = Math.max(0, fx.squeak - dt * 2.339)
  fx.time = Date.now() - elapsedOffset
  fx.stage =
    fx.interim?.id === state.id && fx.interim?.until > performance.now() && state.phase === 'running'
      ? fx.interim.stage
      : state.stage
  const n = ['shipping', 'done'].includes(state.phase) ? 0 : Math.min(state.stages, limits.stages[1])
  for (let i = n + 1; i <= limits.stages[1]; i++) $('station' + i).hidden = true
  return { state, fx, move }
}
function fallback() {
  if (canvas.hidden) return
  canvas.hidden = true
  const other = $('offline')
  other.hidden = false
  import('./light')
    .then(({ light }) => light(other, frame))
    .catch(() => {
      toast('Artwork unavailable. Reload to try again.')
    })
}
canvas.addEventListener('webglcontextlost', fallback)
const gl =
  window.WebGL2RenderingContext &&
  canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'low-power' })
const model = gl?.getExtension('WEBGL_debug_renderer_info')
const software =
  model && /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(model.UNMASKED_RENDERER_WEBGL))
if (!gl || software) fallback()
else
  import('./factory')
    .then(({ factory }) => factory(canvas, frame))
    .catch((e) => {
      console.error(e)
      fallback()
    })
