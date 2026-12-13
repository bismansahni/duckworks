import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// One unit is about the width of a duck. Y is up, Z faces the player.
const ink = 0x173349,
  navy = 0x214a65,
  blue = 0x307d9a,
  teal = 0x159c9d,
  mint = 0x6adbc3,
  cream = 0xfff4d9,
  red = 0xf45435,
  gold = 0xffad17,
  yellow = 0xffd01c,
  orange = 0xff6b0a,
  white = 0xfffefd,
  black = 0x122032,
  tau = Math.PI * 2,
  pi = Math.PI
function add(parent, obj, x = 0, y = 0, z = 0) {
  parent.add(obj)
  obj.position.set(x, y, z)
  return obj
}
const group = (p, ...xyz) => add(p, new T.Group(), ...xyz)
const enamel = new T.MeshPhongMaterial({ vertexColors: true, shininess: 44, specular: 0x37352b })
const shared = new Map()
function primitive(p, geo, c, x, y, z) {
  const mesh = add(p, new T.Mesh(geo, enamel), x, y, z)
  mesh.userData.color = c
  return mesh
}
function box(p, c, x, y, z, w, h, d, r = 0.04) {
  const key = [w, h, d, r].join()
  if (!shared.has(key))
    shared.set(key, r ? new RoundedBoxGeometry(w, h, d, r > 0.14 ? 3 : 1, r) : new T.BoxGeometry(w, h, d))
  return primitive(p, shared.get(key), c, x, y, z)
}
const sphere = new T.SphereGeometry(1, 24, 16),
  small = new T.SphereGeometry(1, 12, 8),
  cylinder = new T.CylinderGeometry(1, 1, 1, 32)
function ball(p, c, x, y, z, a, b = a, d = a) {
  const m = primitive(p, a > 0.26 ? sphere : small, c, x, y, z)
  m.scale.set(a, b, d)
  return m
}
function cyl(p, c, x, y, z, r, h, axis = 'y') {
  const m = primitive(p, cylinder, c, x, y, z)
  m.scale.set(r, h, r)
  if (axis === 'z') m.rotation.x = pi / 2
  if (axis === 'x') m.rotation.z = pi / 2
  return m
}
function ring(p, c, x, y, z, r, h, axis = 'z', angle = tau) {
  const m = primitive(p, new T.TorusGeometry(r, h, 8, 32, angle), c, x, y, z)
  if (axis === 'y') m.rotation.x = -pi / 2
  if (axis === 'x') m.rotation.y = pi / 2
  return m
}
function pipe(p, c, points, r = 0.075) {
  const curve = new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v)))
  return primitive(p, new T.TubeGeometry(curve, 28, r, 10, false), c, 0, 0, 0)
}
// Each rigid assembly shares a single draw call, including its painted details.
function cast(parent) {
  parent.updateWorldMatrix(true, true)
  const inv = parent.matrixWorld.clone().invert()
  const parts = []
  parent.traverse((obj) => {
    if (!obj.isMesh) return
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone()
    g.deleteAttribute('uv')
    const cols = new Float32Array(g.attributes.position.count * 3)
    const color = new T.Color(obj.userData.color)
    for (let i = 0; i < cols.length; i += 3) color.toArray(cols, i)
    g.setAttribute('color', new T.BufferAttribute(cols, 3))
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, obj.matrixWorld))
    parts.push(g)
  })
  const geometry = mergeGeometries(parts)
  parent.clear()
  const mesh = add(parent, new T.Mesh(geometry, enamel))
  mesh.castShadow = mesh.receiveShadow = true
  return parent
}
function duck(big = false) {
  const p = new T.Group()
  ball(p, yellow, 0, 0.327, 0, 0.455, 0.325, 0.52)
  const tail = ball(p, yellow, 0, 0.41, -0.413, 0.305, 0.17, 0.27)
  tail.rotation.x = 0.52
  for (const side of [-1, 1]) {
    const wing = ball(p, big ? 0xffbb13 : gold, 0.39 * side, 0.345, -0.06, 0.102, 0.17, 0.304)
    wing.rotation.x = 0.19
    wing.rotation.y = 0.18 * side
  }
  ball(p, yellow, 0, 0.746, 0.192, 0.39, 0.383, 0.395)
  for (const side of [-1, 1]) {
    ball(p, black, 0.238 * side, 0.798, 0.498, 0.046, 0.062, 0.047)
    ball(p, white, 0.238 * side - 0.012, 0.82, 0.54, 0.012)
    ball(p, 0xff8b35, 0.299 * side, 0.725, 0.422, 0.051, 0.028, 0.022).rotation.y = 0.81 * side
  }
  ball(p, 0xf35c09, 0, 0.627, 0.576, 0.177, 0.049, 0.144)
  ball(p, orange, 0, 0.679, 0.58, 0.204, 0.062, 0.165)
  if (big) {
    const crown = group(p, 0.012, 1.09, 0.16)
    crown.rotation.z = -0.16
    cyl(crown, 0xf48605, 0, 0.044, 0, 0.195, 0.105)
    ring(crown, gold, 0, 0.005, 0, 0.192, 0.024, 'y')
    ring(crown, 0xffec4e, 0, 0.071, 0, 0.194, 0.014, 'y')
    for (let i = 0; i < 7; i++) {
      const a = (i * tau) / 7
      const point = group(crown)
      point.rotation.y = a
      const tip = primitive(point, new T.CylinderGeometry(0.012, 0.099, 0.144, 4), gold, 0, 0.148, 0.193)
      tip.rotation.x = 0.27
      ball(point, 0xffd34c, 0, 0.223, 0.211, 0.033)
    }
    ball(crown, red, 0, 0.075, 0.197, 0.039)
  }
  return cast(p)
}
function worker(p, x, y, z, angle, paper = false, hat = gold, uniform = 0x1677be) {
  const body = group(p, x, y, z)
  body.rotation.y = angle
  for (const i of [-1, 1]) {
    ball(body, ink, i * 0.148, 0.094, 0.032, 0.135, 0.101, 0.185)
    cyl(body, blue, i * 0.136, 0.24, 0, 0.11, 0.26)
    ball(body, cream, i * 0.267, 0.456, 0.052, 0.1, 0.17, 0.099).rotation.z = i * 0.39
    ball(body, 0xfaa568, i * 0.296, 0.388, 0.147, 0.084)
  }
  box(body, uniform, 0, 0.42, 0, 0.46, 0.422, 0.349, 0.126)
  ball(body, 0xffae67, 0, 0.8, 0, 0.29, 0.287, 0.278)
  for (const i of [-1, 1]) ball(body, black, i * 0.112, 0.78, 0.263, 0.03, 0.051, 0.03)
  ball(body, hat, 0, 0.936, 0, 0.321, 0.237, 0.329)
  cyl(body, hat, 0, 0.932, 0.064, 0.365, 0.06)
  box(body, hat, 0, 1.115, 0, 0.071, 0.137, 0.376, 0.05)
  ring(body, ink, 0, 0.714, 0.274, 0.049, 0.011, 'z', Math.PI).rotation.z = Math.PI
  if (uniform === white) {
    for (const side of [-1, 1]) ring(body, ink, 0.116 * side, 0.783, 0.275, 0.096, 0.018)
    box(body, ink, 0, 0.787, 0.273, 0.086, 0.026, 0.018)
  }
  if (paper) {
    box(body, white, 0, 0.54, 0.287, 0.658, 0.347, 0.03, 0.01).rotation.x = -0.23
    for (let k = 0; k < 3; k++)
      box(body, navy, -0.129, 0.61 - 0.07 * k, 0.303 + k * 0.017, 0.254, 0.023, 0.019, 0)
    box(body, blue, 0.15, 0.56, 0.326, 0.202, 0.166, 0.01, 0).rotation.x = -0.23
  }
}
function crate(p, x, y, z, w = 0.72, angle = 0) {
  const b = group(p, x, y + w * 0.456, z)
  b.rotation.y = angle
  box(b, 0xd48a45, 0, 0, 0, w, 0.91 * w, w, 0.05)
  box(b, 0xffbb68, 0, 0.4 * w, 0, w * 1.02, 0.131 * w, w * 1.02, 0.035)
  box(b, 0xffde97, 0, 0.05 * w, 0, w * 0.18, w * 0.845, w * 1.025, 0.008)
  box(b, cream, -0.17 * w, 0, w * 0.513, 0.38 * w, 0.25 * w, 0.02, 0)
  for (let i = 0; i < 4; i++)
    box(b, ink, w * (-0.288 + i * 0.065), 0, w * 0.529, 0.03 * w, 0.154 * w, 0.016, 0)
}
// A deep rolled edge, safety rail and a shallow water tray.
function deck(p) {
  box(p, ink, 0, -0.587, 0, 13.24, 0.68, 5.65, 0.33)
  box(p, blue, 0, -0.39, 0, 13.45, 0.57, 5.86, 0.279)
  box(p, 0x268692, 0, -0.204, 0, 13.55, 0.335, 5.94, 0.158)
  box(p, cream, 0, -0.096, 0, 13.56, 0.23, 5.96, 0.115)
  box(p, 0x88dace, 0, -0.046, 0, 13.22, 0.17, 5.62, 0.082)
  for (const x of [-5.8, -5.45, 4.95, 5.3, 5.65]) cyl(p, ink, x, -0.412, 2.922, 0.061, 0.025, 'z')
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) box(p, cream, side * 6.718, -0.419, -0.72 + i * 0.282, 0.05, 0.188, 0.112)
    for (const z of [-2.49, -1.32, -0.12, 0.98]) cyl(p, gold, side * 6.33, 0.36, z, 0.045, 0.65)
    box(p, gold, side * 6.33, 0.69, -0.76, 0.093, 0.093, 3.57)
    box(p, gold, side * 6.33, 0.36, -0.76, 0.057, 0.057, 3.51)
  }
  for (let x = -5.5; x < 6; x += 1.12) box(p, cream, x, 0.04, 2.53, 0.656, 0.009, 0.06, 0)
  for (let i = 0; i < 3; i++)
    crate(p, 4.7 + (i % 2) * 0.86, 0.03 + Math.floor(i / 2) * 0.75, -1.429, 0.827, 0.25 - i * 0.13)
  crate(p, 5.7, 0.02, -0.51, 0.678, -0.22)

  for (const x of [-6.06, 5.26]) {
    box(p, cream, x, 0.087, 2.19, 0.382, 0.077, 0.379, 0.035)
    primitive(p, new T.CylinderGeometry(0.034, 0.164, 0.422, 16), red, x, 0.332, 2.19)
    cyl(p, white, x, 0.339, 2.19, 0.11, 0.08)
  }
}
function stack(p, x, z, h, r) {
  cyl(p, ink, x, h * 0.5, z, r + 0.08, h)
  cyl(p, cream, x, h * 0.5 + 0.32, z, r + 0.097, h - 0.51)
  for (let j = 0; j < 3; j++) cyl(p, red, x, h - j * 0.906 - 0.147, z, r + 0.105, 0.415)
  cyl(p, red, x, h + 0.097, z, r + 0.161, 0.277)
  ring(p, red, x, h + 0.235, z, r + 0.086, 0.077, 'y')
  cyl(p, ink, x, h + 0.23, z, r + 0.042, 0.019)
  cyl(p, teal, x, 1.394, z, r + 0.211, 2.8)
  cyl(p, ink, x, 2.743, z, r + 0.254, 0.192)
}
function press(p) {
  stack(p, -4.21, -1.59, 4.96, 0.35)
  stack(p, -5.371, -1.01, 3.884, 0.246)
  box(p, navy, -4.739, 0.57, -0.69, 2.221, 1.083, 2.379, 0.186)
  box(p, teal, -4.739, 1.313, -0.69, 2.254, 0.722, 2.413, 0.162)
  for (let i = 0; i < 6; i++) box(p, ink, -5.425 + i * 0.212, 1.314, 0.519, 0.112, 0.356, 0.054)
  pipe(
    p,
    gold,
    [
      [-5.71, 0.12, 0.21],
      [-5.71, 1.92, 0.21],
      [-5.4, 2.24, 0.21],
      [-3.36, 2.24, 0.21],
    ],
    0.124,
  )
  for (const x of [-5.194, -3.899]) cyl(p, orange, x, 2.24, 0.211, 0.165, 0.118, 'x')
  const m = group(p, -1.403, 0, -0.695)
  box(m, ink, 0, 0.367, 0, 4.193, 0.698, 3.288, 0.2)
  box(m, 0x10808a, 0, 1.76, 0, 4.191, 2.897, 3.239, 0.289)
  box(m, teal, 0, 2.125, 0, 4.309, 2.375, 3.357, 0.283)
  box(m, cream, 0, 3.229, 0, 4.431, 0.288, 3.464, 0.137)
  box(m, mint, 0, 3.407, 0, 4.32, 0.155, 3.347, 0.079)
  for (const x of [-1.52, 1.52]) {
    box(m, 0x0b757c, x, 1.972, 1.669, 0.773, 2.109, 0.148, 0.072)
    for (let i = 0; i < 4; i++) box(m, ink, x, 2.809 - i * 0.131, 1.751, 0.46, 0.075, 0.084)
    for (let i = 0; i < 3; i++) cyl(m, [red, yellow, mint][i], x, 1.25 + i * 0.306, 1.775, 0.094, 0.081, 'z')
  }
  box(m, navy, 0, 1.479, 1.733, 2.121, 2.095, 0.28, 0.14)
  box(m, cream, 0, 1.525, 1.895, 2.07, 2.145, 0.279, 0.137)
  box(m, ink, 0, 1.435, 2.019, 1.761, 1.892, 0.159, 0.078)
  box(m, black, 0, 1.447, 2.09, 1.608, 1.685, 0.05)
  for (let i = 0; i < 6; i++) box(m, blue, 0, 2.208 - 0.112 * i, 2.129, 1.608, 0.093, 0.068)
  box(m, ink, 0, 2.882, 1.693, 1.743, 0.567, 0.166, 0.08)
  cyl(m, 0x085f73, 0, 3.537, 0, 1.484, 0.22)
  cyl(m, cream, 0, 3.676, 0, 1.39, 0.121)
  ring(m, gold, 0, 3.76, 0, 1.258, 0.073, 'y')
  pipe(
    p,
    0x136676,
    [
      [0.49, 2.837, -0.987],
      [1.366, 2.837, -0.987],
      [1.764, 2.341, -0.987],
      [1.764, 0.3, -0.987],
    ],
    0.263,
  )
  for (const y of [1.362, 1.971]) cyl(p, cream, 1.765, y, -0.987, 0.306, 0.116)
  box(p, 0x117080, 1.238, 0.611, -0.503, 1.411, 1.128, 1.649, 0.114)
  // Round pressure dial
  cyl(p, ink, 0.921, 1.906, 0.488, 0.545, 0.32, 'z')
  cyl(p, cream, 0.921, 1.906, 0.669, 0.459, 0.101, 'z')
  for (let i = 0; i < 9; i++) {
    const a = (i - 4) * 0.471
    box(
      p,
      i >= 6 ? red : ink,
      0.921 + Math.sin(a) * 0.328,
      1.906 + Math.cos(a) * 0.328,
      0.729,
      0.033,
      0.105,
      0.027,
      0,
    ).rotation.z = -a
  }
}
function depot(p) {
  const m = group(p, 3.439, 0, -0.742)
  box(m, red, 0, 1.271, 0, 2.71, 2.498, 2.68, 0.228)
  box(m, cream, 0, 2.388, 0, 2.938, 0.223, 2.845, 0.105)
  box(m, red, 0, 2.585, 0, 2.898, 0.231, 2.811, 0.106)
  box(m, 0xa73227, 0, 1.135, 1.343, 2.215, 2.01, 0.112)
  box(m, ink, 0, 1.129, 1.414, 1.949, 1.869, 0.125)
  for (let i = 0; i < 3; i++) box(m, cream, 0, 1.967 - 0.134 * i, 1.497, 1.921, 0.127, 0.097)
  for (let i = 0; i < 3; i++) box(m, 0x983329, 1.356, 1.546 - 0.222 * i, -0.482, 0.033, 0.095, 0.715)
  for (let i = 0; i < 7; i++)
    box(m, i % 2 ? red : cream, -1.059 + i * 0.352, 2.175, 1.589, 0.354, 0.143, 0.53).rotation.x = 0.28
  cyl(m, navy, 0, 2.727, 0, 0.547, 0.11)
  cyl(m, cream, 0, 2.811, 0, 0.447, 0.065)
  pipe(
    m,
    gold,
    [
      [1.376, 1.01, 0.607],
      [1.591, 1.012, 0.607],
      [1.745, 0.766, 0.607],
      [1.745, 0.1, 0.607],
    ],
    0.097,
  )
  crate(p, 3.468, 0.03, 0.718, 0.892, 0.096)
  crate(p, 4.437, 0.03, 0.618, 0.793, -0.188)
}
function belt(p) {
  for (const x of [-3.9, -0.9, 1.941, 4.303]) {
    for (const z of [1.026, 1.93]) {
      box(p, ink, x, 0.279, z, 0.298, 0.538, 0.268)
      box(p, navy, x, 0.092, z, 0.464, 0.116, 0.381)
    }
  }
  box(p, ink, 0.16, 0.677, 1.478, 9.74, 0.547, 1.334, 0.226)
  for (const x of [-4.562, 4.882]) {
    cyl(p, ink, x, 0.656, 1.478, 0.336, 1.343, 'z')
    cyl(p, cream, x, 0.656, 2.18, 0.233, 0.084, 'z')
    cyl(p, blue, x, 0.656, 2.237, 0.129, 0.08, 'z')
  }
  box(p, 0x2c5770, 0.16, 0.631, 2.158, 8.833, 0.427, 0.099, 0.045)
  for (let k = 0; k < 18; k++) {
    cyl(p, ink, -4.018 + k * 0.486, 0.631, 2.223, 0.145, 0.065, 'z')
    cyl(p, 0x7198a4, -4.018 + k * 0.486, 0.631, 2.253, 0.093, 0.059, 'z')
  }
  for (const x of [-3.255, 3.779]) {
    const rail = group(p, x, 0.64, 2.32)
    box(rail, gold, 0, 0, 0, 1.513, 0.305, 0.086)
    for (let i = 0; i < 5; i++)
      box(rail, ink, (i - 2) * 0.256, 0, 0.05, 0.125, 0.309, 0.034, 0).rotation.z = -0.419
  }
}
function counter(parent) {
  const strip = document.createElement('canvas')
  strip.width = 512
  strip.height = 144
  const g = strip.getContext('2d')
  const tex = new T.CanvasTexture(strip)
  tex.colorSpace = T.SRGBColorSpace
  const sign = add(
    parent,
    new T.Mesh(new T.PlaneGeometry(1.686, 0.473), new T.MeshBasicMaterial({ map: tex })),
    -1.403,
    2.882,
    1.087,
  )
  const update = (v) => {
    g.fillStyle = '#173349'
    g.fillRect(0, 0, 512, 144)
    g.fillStyle = '#baffe3'
    g.font = 'bold 113px monospace'
    g.textAlign = 'center'
    g.fillText('×' + v, 256, 112, 490)
    tex.needsUpdate = true
  }
  return { sign, update }
}
function station(p, body) {
  // Cantilevered hydraulic ram, striped press bed and separate moving platen.
  box(p, ink, 0, 0.47, -0.45, 0.78, 1.11, 0.31, 0.091)
  box(p, body, 0, 0.58, -0.46, 0.855, 1.16, 0.297, 0.085)
  for (const s of [-1, 1]) {
    cyl(p, cream, s * 0.336, 0.56, -0.248, 0.061, 1.08)
    box(p, ink, s * 0.453, 0.29, 0.596, 0.104, 0.64, 0.156)
    box(p, body, s * 0.453, 0.364, 0.596, 0.118, 0.592, 0.162)
    box(p, navy, s * 0.453, 0.038, 0.596, 0.167, 0.11, 0.184)
  }
  box(p, body, 0, 0.991, 0, 1.09, 0.606, 1.403, 0.116)
  box(p, cream, 0, 1.266, 0, 1.089, 0.104, 1.389, 0.048)
  box(p, ink, 0, 0.722, 0, 0.993, 0.119, 1.284)
  cyl(p, navy, 0, 1.341, 0, 0.289, 0.126)
  cyl(p, gold, 0, 1.447, 0, 0.189, 0.099)
  box(p, ink, 0, 1, 0.694, 0.665, 0.377, 0.068)
  for (const i of [-1, 1]) cyl(p, cream, i * 0.427, 0.993, 0.702, 0.036, 0.042, 'z')
}
function vehicle(p, paint, repair) {
  box(p, ink, 0, 0.371, 0, 3.28, 0.359, 1.22, 0.105)
  box(p, paint, 1.054, 0.932, 0, 1.124, 1.179, 1.32, 0.18)
  box(p, navy, 1.212, 1.13, 0, 0.894, 0.605, 1.357, 0.089)
  box(p, 0x8de3ee, 1.252, 1.157, 0, 0.649, 0.442, 1.374, 0.069)
  box(p, paint, 1.066, 1.493, 0, 1.153, 0.143, 1.34)
  box(p, cream, 1.507, 0.671, 0, 0.375, 0.162, 1.333)
  box(p, paint, -0.58, 0.596, 0, 2.158, 0.37, 1.329)
  if (repair) {
    cyl(p, navy, 1.036, 1.628, 0, 0.202, 0.113)
    ball(p, red, 1.036, 1.694, 0, 0.172, 0.18, 0.172)
    box(p, cream, -0.582, 1.173, 0, 1.998, 1.146, 1.298, 0.147)
    box(p, paint, -0.603, 1.16, 0.647, 1.829, 0.852, 0.051)
    for (const side of [-1, 1]) {
      cyl(p, cream, -0.59 + side * 0.364, 1.16 + side * 0.196, 0.702, 0.16, 0.043, 'z')
      cyl(p, paint, -0.59 + side * 0.41, 1.16 + side * 0.221, 0.746, 0.084, 0.048, 'z')
    }
    box(p, cream, -0.59, 1.16, 0.708, 0.72, 0.119, 0.036).rotation.z = 0.495
  } else {
    for (let i = 0; i < 2; i++) crate(p, -1.08 + i * 0.986, 0.765, 0, 0.9)
    crate(p, -0.63, 1.619, 0, 0.78, 0.1)
  }
  for (const x of [-1.108, 1.114])
    for (const side of [-1, 1]) {
      cyl(p, black, x, 0.346, 0.631 * side, 0.365, 0.205, 'z')
      cyl(p, cream, x, 0.346, 0.744 * side, 0.219, 0.081, 'z')
      cyl(p, navy, x, 0.346, 0.799 * side, 0.09, 0.036, 'z')
    }
}
function lab(p) {
  cyl(p, ink, 0, 0.081, 0, 0.771, 0.161)
  cyl(p, cream, 0, 0.181, 0, 0.694, 0.12)
  ring(p, navy, -0.161, 1.036, 0, 0.8, 0.18, 'z', pi * 1.04).rotation.z = -1.403
  box(p, teal, -0.255, 0.618, 0, 1.225, 0.118, 0.87)
  cyl(p, yellow, -0.52, 0.73, 0, 0.082, 0.133)
  const barrel = group(p, -0.294, 1.985, 0)
  barrel.rotation.z = 0.34
  cyl(barrel, ink, 0, 0, 0, 0.211, 1.807)
  cyl(barrel, cream, 0, 0, 0, 0.342, 1.18)
  cyl(barrel, teal, 0, 0.488, 0, 0.36, 0.219)
  cyl(barrel, ink, 0, 0.9, 0, 0.306, 0.114)
  cyl(p, orange, 0.502, 1.22, 0.164, 0.164, 0.122, 'z')
}
function freighter(p) {
  box(p, red, 0, 0.14, 0, 4.578, 0.478, 1.65, 0.227)
  box(p, navy, 0, 0.522, 0, 4.734, 0.46, 1.708, 0.203)
  box(p, cream, -1.535, 1.142, 0, 1.048, 1.094, 1.48, 0.086)
  box(p, teal, -1.536, 1.412, 0, 1.092, 0.314, 1.54, 0.062)
  cyl(p, red, -1.539, 1.846, 0, 0.22, 0.571)
  cyl(p, ink, -1.539, 2.15, 0, 0.251, 0.145)
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 2 - (i === 2); j++) {
      box(p, [gold, teal, red, blue][i + j], -0.432 + i * 1.032, 1.052 + j * 0.624, 0, 0.978, 0.588, 1.445)
      for (let k = 0; k < 5; k++)
        box(p, cream, -0.76 + i * 1.032 + k * 0.165, 1.044 + j * 0.624, 0.733, 0.021, 0.374, 0.021, 0)
    }
  }
}
export function toys() {
  const parts = {}
  const make = (id, paint) => {
    const p = new T.Group()
    paint(p)
    parts[id] = cast(p)
  }
  make('shop', (p) => {
    deck(p)
    press(p)
    depot(p)
    belt(p)
    cyl(p, orange, 3.439, 3.01, -0.742, 0.306, 0.305)
    ball(p, orange, 3.439, 3.153, -0.742, 0.301, 0.195, 0.301)
    cyl(p, yellow, 3.439, 3.008, -0.742, 0.31, 0.078)
  })
  make('needle', (p) => {
    box(p, red, 0, 0.12, 0, 0.055, 0.359, 0.063)
    cyl(p, ink, 0, 0, 0, 0.078, 0.041, 'z')
  })
  make('roller', (p) => {
    for (let i = 0; i < 32; i++) box(p, 0x416279, -4.727 + i * 0.308, 0, 0, 0.28, 0.102, 1.34, 0.039)
  })
  make('block', (p) => {
    box(p, yellow, 0, 0.465, 0, 0.94, 0.927, 0.91, 0.123)
    box(p, 0xffb215, 0, 0.22, 0, 0.944, 0.11, 0.925, 0.037)
    for (const x of [-0.224, 0, 0.224]) box(p, 0xffed68, x, 0.926, 0, 0.108, 0.024, 0.629, 0.014)
  })
  make('press', (p) => station(p, teal))
  make('active', (p) => station(p, red))
  make('blade', (p) => {
    cyl(p, cream, 0, 0.223, 0, 0.142, 0.583)
    box(p, gold, 0, 0, 0, 0.77, 0.149, 1.118)
    for (let k = -1; k < 2; k++) box(p, ink, k * 0.212, 0, 0.561, 0.108, 0.138, 0.021, 0).rotation.z = -0.33
    box(p, white, 0, -0.135, 0, 0.064, 0.178, 1.05)
  })
  make('apron', (p) => {
    box(p, navy, 0, -0.348, 0, 10.663, 0.515, 2.459, 0.192)
    box(p, cream, 0, -0.114, 0, 10.668, 0.121, 2.479)
    box(p, teal, 0, -0.041, 0, 10.511, 0.093, 2.32)
    belt(group(p, -0.16, -1, -1.48))
    box(p, ink, 0, 0.016, 0, 9.75, 0.079, 1.502)
    for (let j = 0; j < 31; j++) box(p, 0x416279, -4.599 + j * 0.306, 0.06, 0, 0.286, 0.061, 1.37, 0.021)
  })
  make('bridge', (p) => {
    box(p, navy, 0, -0.167, 0, 9.87, 0.271, 1.051, 0.105)
    box(p, gold, 0, -0.142, 0.521, 9.65, 0.079, 0.046)
    for (let j = 0; j < 31; j++) box(p, ink, -4.588 + j * 0.305, 0, 0, 0.286, 0.096, 1.028)
  })
  make('mechanic', (p) => worker(p, 0, 0, 0, 0.38))
  make('frank', (p) => worker(p, 0, 0, 0, 0.47, false, 0x06bbd9, navy))
  make('bob', (p) => worker(p, 0, 0, 0, -0.12, false, red, teal))
  make('scientist', (p) => worker(p, 0, 0, 0, -0.36, false, cream, white))
  make('reader', (p) => worker(p, 0, 0, 0, 0.695, true))
  make('crate', (p) => crate(p, 0, 0, 0, 0.854, 0.04))
  make('van', (p) => vehicle(p, red, true))
  make('lorry', (p) => vehicle(p, teal, false))
  make('ship', freighter)
  make('scope', lab)
  make('lens', (p) => {
    ring(p, ink, 0, 1.258, 0, 0.627, 0.079)
    ring(p, 0xb9ebfe, 0, 1.258, 0, 0.551, 0.03)
    cyl(p, red, 0.614, 0.489, 0, 0.103, 0.985).rotation.z = 0.67
  })
  make('orbit', (p) => {
    for (let i = 0; i < 3; i++) {
      const m = ring(p, [0x62e9ff, 0xb283ff, 0xff9c40][i], 0, 0, 0, 1.772, 0.04)
      m.rotation.x = i + 0.8
      m.rotation.z = i
      m.rotation.y = (i + 1) * 1.3
    }
    ball(p, 0xfc69ed, 1.206, 0.978, 0, 0.164)
    ball(p, 0x44fcff, -1.295, -0.777, 0.316, 0.154)
  })
  make('puff', (p) => ball(p, white, 0, 0, 0, 1))
  make('spring', (p) => {
    for (let k = 0; k < 6; k++) ring(p, cream, 0, 0.08 + k * 0.169, 0, 0.293, 0.042, 'y')
    cyl(p, red, 0, 1.02, 0, 0.385, 0.114)
  })
  make('vacuum', (p) => {
    cyl(p, navy, 0, 0.18, 0, 0.361, 0.245)
    cyl(p, teal, 0, 0.414, 0, 0.234, 0.493)
    pipe(
      p,
      ink,
      [
        [0, 0.571, 0],
        [0.041, 1.173, 0],
        [0.68, 1.439, 0],
        [1.415, 0.822, 0],
      ],
      0.151,
    )
  })
  parts.royal = duck(true)
  parts.duck = duck()
  return parts
}

import { pose, view } from './line.js'
export function factory(canvas, frame) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-8, 8, 5, -5, 0.1, 86)
  const software = /swiftshader|llvmpipe/i.test(
    renderer
      .getContext()
      .getParameter(
        renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || 0x1f01,
      ),
  )
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  add(scene, new T.HemisphereLight(0xfffaff, 0xc2dafb, 1.811))
  const key = add(scene, new T.DirectionalLight(0xffefda, 2.42), -6, 11, 6)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -9, right: 9, bottom: -7, top: 8, near: 0.1, far: 34 })
  key.shadow.mapSize.setScalar(software ? 512 : 1536)
  key.shadow.bias = -0.00028
  key.shadow.normalBias = 0.026
  key.shadow.radius = 3
  add(scene, new T.DirectionalLight(0xfff9ee, 1.576), 3, 6, -5)
  const models = toys(),
    pool = {},
    update = pose(),
    sign = counter(scene)
  let w,
    h,
    last = 0,
    base
  const v = new T.Vector3()
  function size() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    renderer.setPixelRatio(software ? Math.min(1, 1440 / w) : Math.min(2, devicePixelRatio, 1950 / w))
    renderer.setSize(w, h, false)
  }
  size()
  new ResizeObserver(size).observe(canvas)
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const used = {}
  function put(name, x, y, z, scale, yaw = 0, tilt = 0) {
    if (name === 'front') name = 'duck'
    const group = (pool[name] ??= [])
    const index = used[name] ?? 0
    const obj = (group[index] ??= add(scene, models[name].clone()))
    used[name] = index + 1
    obj.visible = true
    obj.position.set(x, y, z)
    obj.scale.setScalar(scale)
    obj.rotation.set(0, yaw, tilt, 'ZXY')
  }
  function loop(now) {
    if (canvas.hidden) return
    requestAnimationFrame(loop)
    if (document.hidden || now - last < (software ? 66 : reduce.matches ? 64 : 16)) return
    const dt = Math.min(0.16, (now - last) / 1000)
    last = now
    const { state, fx, move } = frame(dt)
    const { y, span } = view(w, h, state)
    const top = (span * h) / (2 * w)
    Object.assign(camera, { left: -span / 2, right: span / 2, top, bottom: -top })
    camera.position.set(5.64, 7.633 + y, 23.659)
    camera.lookAt(0, y, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    for (const id in pool) used[id] = 0
    if (base !== state.base) sign.update((base = state.base))
    update(reduce.matches ? dt * 0.2 : dt, state, fx, put, (id, x, y, z) => {
      v.set(x, y, z).project(camera)
      move(id, (v.x + 1) * 0.5 * w, (1 - v.y) * 0.5 * h, (2 * w) / span)
    })
    for (const id in pool) for (let i = used[id]; i < pool[id].length; i++) pool[id][i].visible = false
    renderer.render(scene, camera)
  }
  requestAnimationFrame(loop)
}
