// Three printed cards standing on a floodlit pitch, for make.mjs. Nothing here is shipped to the app.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const HIGH = 504 / 360, WIDE = 1.7, TALL = WIDE * HIGH, ROUND = .09
const load = async src => { const t = await new THREE.TextureLoader().loadAsync(src); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t }

function outline() {
  const s = new THREE.Shape(), x = WIDE / 2, y = TALL / 2, r = ROUND
  s.moveTo(r - x, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, r - y); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y)
  s.lineTo(r - x, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, r - y); s.quadraticCurveTo(-x, -y, r - x, -y)
  return s
}

export async function stage(canvas, faces, pitch, width, height) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(width, height, false)
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NeutralToneMapping
  const scene = new THREE.Scene()
  scene.background = await load(pitch)
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .03).texture; scene.environmentIntensity = .7
  const camera = new THREE.PerspectiveCamera(24.8, width / height, .1, 60)
  camera.position.set(0, 1.7, 8.3); camera.lookAt(0, 1.36, 0)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: .55 }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor)
  const light = (colour, power, at, spread, shadow) => {
    const lamp = new THREE.SpotLight(colour, power, 0, spread, .9)
    lamp.position.set(...at); lamp.target.position.set(0, 1, 0); lamp.castShadow = shadow
    if (shadow) { lamp.shadow.mapSize.set(4096, 4096); lamp.shadow.radius = 8; lamp.shadow.bias = -.0004 }
    scene.add(lamp, lamp.target)
  }
  light('#ffffff', 230, [2.5, 7.5, 7], .5, true); light('#d8e6ff', 160, [-5, 4, -3.5], .7); light('#d8e6ff', 160, [5, 4, -3.5], .7)

  const shape = outline(), front = new THREE.ShapeGeometry(shape, 16), board = new THREE.ExtrudeGeometry(shape, { depth: .035, bevelEnabled: false, curveSegments: 16 })
  const uv = front.getAttribute('uv'), point = front.getAttribute('position')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, point.getX(i) / WIDE + .5, point.getY(i) / TALL + .5)
  const places = [[-1.9, -.4, .24], [-.03, -.05, .06], [1.8, .3, -.16]]
  for (const [i, [x, z, turn]] of places.entries()) {
    const card = new THREE.Group()
    const back = new THREE.Mesh(board, new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: .6 })); back.position.z = -.036; back.castShadow = true
    card.add(back, new THREE.Mesh(front, new THREE.MeshPhysicalMaterial({ map: await load(faces[i]), roughness: .32, metalness: .12, clearcoat: 1, clearcoatRoughness: .12, iridescence: .35 })))
    card.position.set(x, .07 + TALL / 2, z); card.rotation.set(-.07, turn, 0, 'YXZ'); scene.add(card)
    const foot = new THREE.Mesh(new THREE.BoxGeometry(.9, .09, .26), new THREE.MeshPhysicalMaterial({ color: '#e9fff2', roughness: .1, clearcoat: 1, transparent: true, opacity: .5 }))
    foot.position.set(x, .05, z); foot.rotation.y = turn; scene.add(foot)
  }
  renderer.render(scene, camera)
  return canvas.toDataURL('image/png')
}
