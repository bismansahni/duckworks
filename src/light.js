import { pose, view } from './line.js'
import { parts } from './parts.js'
// Software WebGL would otherwise render the same models very slowly.
// These transparent orthographic renders share their real-world pivot points.
export async function light(canvas, frame) {
  const g = canvas.getContext('2d')
  const images = {}
  await Promise.all(
    Object.keys(parts).map((id) => {
      const image = (images[id] = new Image())
      image.src = '/parts/' + id + '.webp'
      return image.decode()
    }),
  )
  const update = pose(),
    reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let w,
    h,
    last = 0
  function size() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    const ratio = Math.min(2, devicePixelRatio, 2304 / w)
    canvas.width = w * ratio
    canvas.height = h * ratio
    g.scale(ratio, ratio)
    g.imageSmoothingQuality = 'high'
  }
  size()
  new ResizeObserver(size).observe(canvas)
  function loop(now) {
    requestAnimationFrame(loop)
    if (document.hidden || now - last < (reduce.matches ? 65 : 30)) return
    const dt = Math.min(0.16, (now - last) / 1000)
    last = now
    const { state, fx, move } = frame(dt)
    const { y, span } = view(w, h, state),
      u = w / span
    const px = (a, c) => w / 2 + (0.973 * a - 0.232 * c) * u
    const py = (a, b, c) => h / 2 + (0.069 * a - 0.954 * (b - y) + 0.291 * c) * u
    g.clearRect(0, 0, w, h)
    function put(id, x, b, z, size, yaw, tilt = 0) {
      const [width, height, center] = parts[id]
      const a = width * u * size,
        d = height * u * size
      g.save()
      g.translate(px(x, z), py(x, b + center * size, z))
      g.rotate(-tilt)
      if (yaw < -0.5) g.scale(-1, 1)
      g.drawImage(images[id], -a / 2, -d / 2, a, d)
      g.restore()
      if (id === 'shop') {
        g.save()
        g.translate(px(-1.403, 1.087), py(-1.403, 2.882, 1.087))
        g.rotate(0.068)
        g.font = 'bold ' + 0.377 * u + 'px monospace'
        g.fillStyle = '#baffe3'
        g.textAlign = 'center'
        g.fillText('×' + state.base, 0, 0.13 * u)
        g.restore()
      }
    }
    update(reduce.matches ? dt * 0.2 : dt, state, fx, put, (id, x, b, z) =>
      move(id, px(x, z), py(x, b, z), u * 2),
    )
  }
  requestAnimationFrame(loop)
}
