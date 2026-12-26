// The 3D scene behind the moving drills on /training (owner, 26 Dec 2026): a cartoon footballer who is nobody
// real, on a pitch, with ball, cones and wall. motions.mjs says where every joint is at each moment; the scene
// is drawn offline by render-motion.mjs and the app ships only the files. The drills that do not move yet are
// still drawn by scene.js.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const rad = degrees => THREE.MathUtils.degToRad(degrees ?? 0)
const FAR = 24
let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647

function painted(width, height, paint) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  paint(canvas.getContext('2d'), width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 16
  return texture
}

// Mown stripes and blades of grass; one tile repeats, so a pitch that rolls by whole tiles comes back to itself.
const grass = () => {
  const texture = painted(1024, 1024, (g, size) => {
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#3f8a34' : '#4a983c'; g.fillRect(0, i * 256, size, 256) }
    for (let i = 0; i < 40000; i++) {
      const x = random() * size, y = random() * size
      g.strokeStyle = random() > .5 ? 'rgba(150,215,95,.16)' : 'rgba(30,95,30,.16)'
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + random() * 4 - 2, y - 4 - random() * 5); g.stroke()
    }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

const horizon = () => painted(4096, 1024, (g, w, h) => {
  const sky = g.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#6db9f2'); sky.addColorStop(.75, '#cfeafc'); sky.addColorStop(1, '#e8f6ff')
  g.fillStyle = sky; g.fillRect(0, 0, w, h)
  g.filter = 'blur(9px)'
  for (const [colour, top, size] of [['#8fc09a', 890, 46], ['#6aa678', 930, 40]]) {
    g.fillStyle = colour
    for (let x = -40; x < w + 60; x += 34) { g.beginPath(); g.arc(x, top + random() * 50, size * (.7 + random() * .6), 0, 7); g.fill() }
    g.fillRect(0, top + 40, w, h)
  }
})

// A football's 12 pentagons and 20 hexagons: every point takes the colour of its nearest centre.
const leather = () => {
  const corners = new THREE.IcosahedronGeometry(1).getAttribute('position'), black = [], white = []
  const corner = i => V().fromBufferAttribute(corners, i).normalize()
  for (let i = 0; i < corners.count; i++) if (!black.some(p => p.distanceTo(corner(i)) < .1)) black.push(corner(i))
  for (let i = 0; i < corners.count; i += 3) white.push(corner(i).add(corner(i + 1)).add(corner(i + 2)).normalize())
  return painted(384, 192, (g, w, h) => {
    const image = g.createImageData(w, h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const up = (y + .5) / h * Math.PI, round = (x + .5) / w * 2 * Math.PI
      const point = V(-Math.cos(round) * Math.sin(up), Math.cos(up), Math.sin(round) * Math.sin(up))
      const near = [...black.map(p => [p.angleTo(point) + .055, 24]), ...white.map(p => [p.angleTo(point), 250])].sort((a, b) => a[0] - b[0])
      const seam = near[0][1] === 250 && near[1][0] - near[0][0] < .03
      image.data.set([...Array(3).fill(seam ? 160 : near[0][1]), 255], (y * w + x) * 4)
    }
    g.putImageData(image, 0, 0)
  })
}

const matt = (color, roughness = .7) => new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide })
const KITS = {
  green: { shirt: '#12b85a', trim: '#0B1220', shorts: '#141c2c', hem: '#16E06E', skin: '#e3a27c', hair: '#20160f' },
  blue: { shirt: '#2b62e3', trim: '#ffffff', shorts: '#f4f6fa', hem: '#2b62e3', skin: '#c98a62', hair: '#120d0a' },
}
const sphere = new THREE.SphereGeometry(1, 40, 32)
const put = (parent, geometry, material, at = [0, 0, 0], scale = [1, 1, 1], turn = [0, 0, 0]) => {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...at); mesh.scale.set(...scale); mesh.rotation.set(...turn)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
const group = (parent, at = [0, 0, 0], turn = [0, 0, 0]) => {
  const node = new THREE.Group()
  node.position.set(...at); node.rotation.set(...turn.map(rad))
  parent.add(node)
  return node
}
// A smooth round solid through [radius, height] points.
const lathe = points => new THREE.LatheGeometry(
  new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(40).map(p => new THREE.Vector2(Math.max(p.x, .0005), p.y)), 36)
const hoop = (radius, thick) => new THREE.TorusGeometry(radius, thick, 10, 36)
const FLAT = [Math.PI / 2, 0, 0]

const skull = sphere.clone()
for (let i = 0, p = skull.getAttribute('position'); i < p.count; i++) if (p.getY(i) < 0) {
  const y = p.getY(i)
  p.setX(i, p.getX(i) * (1 - .24 * y * y)); p.setZ(i, p.getZ(i) * (1 - .12 * y * y))
}
skull.computeVertexNormals()

function head(parent, m) {
  const white = matt('#ffffff', .5), dark = matt('#1a1210', .4)
  put(parent, skull, m.skin, [0, 0, 0], [.128, .152, .135])
  for (const s of [-1, 1]) {
    put(parent, sphere, m.skin, [s * .127, -.012, -.005], [.02, .034, .026])
    put(parent, sphere, white, [s * .047, .008, .119], [.022, .025, .012])
    put(parent, sphere, dark, [s * .046, .007, .129], [.0135, .0175, .007])
    put(parent, new THREE.CapsuleGeometry(.0055, .032, 6, 12), m.hair, [s * .049, .048, .128], [1, 1, .6], [0, s * .3, Math.PI / 2 + s * .1])
  }
  put(parent, sphere, m.skin, [0, -.022, .137], [.014, .016, .014])
  put(parent, new THREE.TorusGeometry(.026, .0045, 8, 24, Math.PI * .8), matt('#9c4a3c'), [0, -.045, .1225], [1.1, .8, 1], [.3, 0, Math.PI * 1.1])
  put(parent, new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, Math.PI * .56), m.hair, [0, .022, -.018], [.14, .152, .142], [-.42, 0, 0])
  for (const [x, y, z, r, lean] of [[-.085, .112, .085, .05, .5], [-.035, .13, .1, .055, .3], [.02, .135, .098, .056, -.1], [.072, .118, .086, .05, -.5], [0, .15, .03, .075, 0], [-.07, .135, .01, .06, .4], [.07, .137, .01, .06, -.4], [0, .12, -.08, .08, 0]])
    put(parent, sphere, m.hair, [x, y, z], [r, r * .62, r], [.45, 0, lean])
}

function arm(torso, side, turn, elbow, m) {
  const upper = group(torso, [side * .225, .495, 0], turn), lower = group(upper, [0, -.262, 0], [elbow, 0, 0])
  put(upper, lathe([[0, .062], [.05, .045], [.07, 0], [.066, -.07], [.068, -.15]]), m.shirt)
  put(upper, hoop(.066, .007), m.trim, [0, -.148, 0], [1, 1, 1], FLAT)
  put(upper, lathe([[.05, -.06], [.05, -.15], [.042, -.24], [.038, -.275], [0, -.3]]), m.skin)
  put(lower, lathe([[0, .04], [.036, .02], [.043, -.05], [.036, -.15], [.026, -.235], [0, -.25]]), m.skin)
  put(lower, sphere, m.skin, [0, -.275, .004], [.026, .045, .036])
  put(lower, new THREE.CapsuleGeometry(.0115, .035, 6, 12), m.skin, [-side * .012, -.262, .034], [1, 1, 1], [-.6, 0, 0])
  put(lower, sphere, m.skin, [0, -.312, .012], [.021, .03, .03])
}

// The lengths (hip .1 out and .05 down, thigh .39, shin .42, ankle .074 above the ground) are motions.mjs's too.
function leg(root, side, { turn, knee, ankle }, m) {
  const upper = group(root, [side * .1, -.05, 0], turn), lower = group(upper, [0, -.39, 0], [knee, 0, 0]), foot = group(lower, [0, -.42, 0], [ankle, 0, 0])
  put(upper, lathe([[0, .1], [.08, .07], [.106, 0], [.108, -.12], [.112, -.25]]), m.shorts)
  put(upper, hoop(.11, .006), m.hem, [0, -.247, 0], [1, 1, 1], FLAT)
  put(upper, lathe([[.088, -.1], [.086, -.22], [.07, -.32], [.061, -.39], [0, -.45]]), m.skin)
  put(lower, lathe([[0, .058], [.05, .035], [.058, -.01], [.055, -.05]]), m.skin)
  put(lower, lathe([[.057, -.045], [.064, -.065], [.068, -.14], [.056, -.25], [.041, -.36], [.043, -.44]]), m.sock)
  put(lower, hoop(.0615, .0065), m.hem, [0, -.07, 0], [1, 1, 1], FLAT)
  put(foot, sphere, m.boot, [0, -.017, 0], [.05, .055, .062])
  put(foot, sphere, m.boot, [0, -.035, .085], [.051, .04, .105])
  put(foot, sphere, m.sole, [0, -.058, .06], [.052, .016, .135])
  for (const z of [.075, .1, .125]) put(foot, new THREE.CapsuleGeometry(.0035, .035, 4, 8), m.sock, [0, .0025 - (z - .075) * .22, z], [1, 1, 1], [0, 0, Math.PI / 2])
}

function player(scene, kit, pose) {
  const c = KITS[kit]
  const m = { skin: matt(c.skin, .6), shirt: matt(c.shirt, .8), trim: matt(c.trim, .8), shorts: matt(c.shorts, .85), hem: matt(c.hem, .7), sock: matt('#fbfbfb', .9), boot: matt('#151a24', .35), sole: matt('#16E06E', .5), hair: matt(c.hair, .75) }
  const root = group(scene, pose.root, [0, pose.yaw, 0])
  put(root, sphere, m.shorts, [0, 0, 0], [.185, .15, .135])
  const torso = group(root, [0, 0, 0], pose.torso)
  put(torso, lathe([[.158, -.03], [.162, .08], [.176, .26], [.19, .4], [.178, .5], [.12, .565], [.066, .585]]), m.shirt, [0, 0, 0], [1.08, 1, .72])
  put(torso, hoop(.064, .013), m.trim, [0, .583, 0], [1.08, .82, 1], FLAT)
  put(torso, new THREE.CapsuleGeometry(.05, .1, 8, 24), m.skin, [0, .61, 0])
  head(group(group(torso, [0, .62, 0], pose.head), [0, .155, 0]), m)
  for (const [side, name] of [[1, 'left'], [-1, 'right']]) {
    arm(torso, side, pose[name].arm, pose[name].elbow, m)
    leg(root, side, pose[name], m)
  }
}

let renderer, textures
export function render(canvas, { width, height, camera: [from, at, fov], tile = 5.3, rolled = 0, line = 'behind', players, balls = [], cones = [], wall, sun: light = [3.5, 7, 4] }) {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.toneMapping = THREE.NeutralToneMapping
    textures = { grass: grass(), horizon: horizon(), leather: leather(), light: new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture }
  }
  renderer.setSize(width, height, false)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#cfeafc')
  scene.environment = textures.light
  scene.environmentIntensity = .38
  const camera = new THREE.PerspectiveCamera(fov, width / height, .1, 100)
  camera.position.set(...from); camera.lookAt(...at)
  scene.add(new THREE.HemisphereLight('#dff1ff', '#6a9a58', .55))
  const sun = new THREE.DirectionalLight('#fff1d6', 2.9)
  sun.position.set(...light); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.bias = -.0004; sun.shadow.normalBias = .012
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 })
  scene.add(sun)

  // The pitch rolls under a player who runs, so the camera follows without moving.
  textures.grass.repeat.set(2 * FAR / tile, 2 * FAR / tile)
  textures.grass.offset.y = (-rolled / tile) % 1
  const pitch = put(scene, new THREE.PlaneGeometry(2 * FAR, 2 * FAR), new THREE.MeshStandardMaterial({ map: textures.grass, roughness: 1, envMapIntensity: .3 }), [0, 0, 0], [1, 1, 1], [-Math.PI / 2, 0, 0])
  pitch.castShadow = false
  put(scene, new THREE.CylinderGeometry(FAR - .5, FAR - .5, 15, 96, 1, true), new THREE.MeshBasicMaterial({ map: textures.horizon, side: THREE.BackSide, toneMapped: false }), [0, 7.2, 0]).castShadow = false
  if (line !== 'none') put(scene, new THREE.PlaneGeometry(2 * FAR, .09), matt('#ffffff'), line === 'behind' ? [0, .004, -1.6] : [-1.7, .004, 0], [1, 1, 1], [-Math.PI / 2, 0, line === 'behind' ? 0 : Math.PI / 2])

  for (const { kit = 'green', ...pose } of players) player(scene, kit, pose)
  for (const { at: [x, y, z], turn = 0 } of balls) put(scene, sphere, new THREE.MeshStandardMaterial({ map: textures.leather, roughness: .35 }), [x, y, z], [.112, .112, .112], [turn, .4, .2])
  const orange = matt('#ff6a13', .5)
  for (const [x, z] of cones) {
    put(scene, new THREE.CylinderGeometry(.022, .1, .26, 32), orange, [x, .145, z])
    put(scene, new THREE.CylinderGeometry(.054, .077, .065, 32), matt('#ffffff', .5), [x, .165, z])
    put(scene, new THREE.CylinderGeometry(.14, .15, .02, 32), orange, [x, .01, z])
  }
  if (wall) put(scene, new THREE.BoxGeometry(3.4, 1.3, .2), matt('#f1ece2'), [0, .65, wall + .1])
  renderer.render(scene, camera)
  // Thrown away with the frame: hundreds of frames are drawn in one page.
  scene.traverse(node => { if (node.geometry && node.geometry !== sphere && node.geometry !== skull) node.geometry.dispose(); node.material?.dispose() })
  return canvas.toDataURL('image/png')
}
