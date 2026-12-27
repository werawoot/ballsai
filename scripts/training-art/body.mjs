// How a player's body is worked out for the moving drills (motions.mjs): feet and hands are put where the drill puts
// them, on the ground or the ball, and the joints follow, so a standing foot does not slide. z is the way the player
// faces, x their left, all in metres.
export const TAU = Math.PI * 2
export const degrees = radians => radians * 180 / Math.PI
export const mix = (a, b, share) => a + (b - a) * share
export const ease = share => { const s = Math.min(1, Math.max(0, share)); return s * s * (3 - 2 * s) }
/** How high a jump is, from 0 to 1 and down again, `air` of the way through it. */
export const arc = air => 4 * air * (1 - air)
/** The share of the way from `from` to `to`, eased. */
export const between = (t, from, to) => ease((t - from) / (to - from))
/** Eased through [time, value] points. */
export const through = (t, points) => {
  const next = points.findIndex(([time]) => time > t)
  if (next === 0) return points[0][1]
  if (next === -1) return points.at(-1)[1]
  const [[t0, a], [t1, b]] = [points[next - 1], points[next]]
  return mix(a, b, between(t, t0, t1))
}

export const HIP = { out: .1, down: .05 }, THIGH = .39, SHIN = .42, SOLE = .074, BALL = .112
const SHOULDER = { out: .225, up: .495 }, UPPER = .262, FOREARM = .29

// Turns as three.js takes them: x, then y, then z, in degrees, each about the axes the one before left.
const mul = (a, b) => a.map(row => [0, 1, 2].map(c => row[0] * b[0][c] + row[1] * b[1][c] + row[2] * b[2][c]))
const flip = m => [0, 1, 2].map(r => [0, 1, 2].map(c => m[c][r]))
const apply = (m, v) => m.map(row => row[0] * v[0] + row[1] * v[1] + row[2] * v[2])
export function matrix([x, y, z]) {
  const [a, b, c] = [x, y, z].map(angle => angle * Math.PI / 180), [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)]
  return [[cb * cc, -cb * sc, sb], [ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb], [sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb]]
}
const angles = m => [Math.atan2(-m[1][2], m[2][2]), Math.asin(Math.max(-1, Math.min(1, m[0][2]))), Math.atan2(-m[0][1], m[0][0])].map(degrees)
/** One turn after another, about the axes of the pitch. */
export const turned = (...turns) => angles(turns.reduce((m, turn) => mul(matrix(turn), m), matrix([0, 0, 0])))
const about = ([x, y, z], angle) => { // a turn about any axis
  const l = Math.hypot(x, y, z), [i, j, k] = [x / l, y / l, z / l], t = angle * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), d = 1 - c
  return [[c + i * i * d, i * j * d - k * s, i * k * d + j * s], [j * i * d + k * s, c + j * j * d, j * k * d - i * s], [k * i * d - j * s, k * j * d + i * s, c + k * k * d]]
}

/** A limb of two bones that ends at `to` (seen from its root), its joint bending back (1, a knee) or forward (-1, an
 * elbow), and swung `out` degrees about the line from root to end. */
function limb(to, first, second, way, out = 0) {
  const [x, y, z] = to, reach = Math.min(Math.hypot(x, y, z), first + second - .002)
  const bend = way * (Math.PI - Math.acos(Math.max(-1, Math.min(1, (first ** 2 + second ** 2 - reach ** 2) / (2 * first * second)))))
  const along = first + second * Math.cos(bend), back = -second * Math.sin(bend)
  const splay = Math.asin(Math.max(-1, Math.min(1, x / along)))
  const swing = Math.atan2(back, along * Math.cos(splay)) - Math.atan2(z, -y)
  const turn = [degrees(swing), 0, degrees(splay)]
  return { turn: out ? angles(mul(about(to, out), matrix(turn))) : turn, bend: degrees(bend), swing: degrees(swing) }
}
const from = (point, origin, frame) => apply(flip(frame), point.map((v, i) => v - origin[i]))

/** The leg whose sole is at `foot` ([x, height, z] on the pitch, `pitch` degrees toes down), the knee turned `out`. */
export function leg(side, root, turn, frame, foot, pitch = 0, out = 0) {
  const hip = [side * HIP.out, -HIP.down, 0], ankle = from([foot[0], foot[1] + SOLE, foot[2]], root, frame).map((v, i) => v - hip[i])
  const { turn: thigh, bend, swing } = limb(ankle, THIGH, SHIN, 1, side * out)
  return { turn: thigh, knee: bend, ankle: pitch - swing - bend - turn[0] }
}
/** The arm whose hand is at `hand` on the pitch. */
function reach(side, root, frame, hand, out = 0) {
  const { turn, bend } = limb(from(hand, root, frame).map((v, i) => v - [side * SHOULDER.out, SHOULDER.up, 0][i]), UPPER, FOREARM, -1, side * out)
  return { arm: turn, elbow: bend }
}
export const arms = (left, right, elbow) => [{ arm: left, elbow }, { arm: right, elbow }]
/** A whole player. `turn` is how the hips are turned (or `yaw` alone); a foot is [[x, height, z], pitch, out] or a leg's own
 * angles; `hands` are places on the pitch ([place, out]), `arms` angles. */
export function body({ root, yaw = 0, turn = [0, yaw, 0], torso = [0, 0, 0], head = [0, 0, 0], feet, arms: swung, hands, ...rest }) {
  const hips = matrix(turn), chest = mul(hips, matrix(torso))
  const legs = feet.map((foot, i) => Array.isArray(foot) ? leg(i ? -1 : 1, root, turn, hips, ...foot) : foot)
  const upper = [0, 1].map(i => hands?.[i] ? reach(i ? -1 : 1, root, chest, ...hands[i]) : swung[i])
  return { root, turn, torso, head, feet: feet.map(foot => Array.isArray(foot) ? foot[0] : null), left: { ...legs[0], ...upper[0] }, right: { ...legs[1], ...upper[1] }, ...rest }
}

const plus = (a, b) => a.map((v, i) => v + b[i])
/** Where a pose's joints are on the pitch, with how thick the player is there: [place, thickness]. */
export function joints({ root, turn, torso, head, left, right }) {
  const hips = matrix(turn), chest = mul(hips, matrix(torso)), neck = plus(root, apply(chest, [0, .62, 0]))
  const limbs = (side, { turn: hip, knee: bend, ankle: tilt, arm, elbow: fold }) => {
    const thigh = mul(hips, matrix(hip)), shin = mul(thigh, matrix([bend, 0, 0])), boot = mul(shin, matrix([tilt, 0, 0]))
    const knee = plus(plus(root, apply(hips, [side * HIP.out, -HIP.down, 0])), apply(thigh, [0, -THIGH, 0])), ankle = plus(knee, apply(shin, [0, -SHIN, 0]))
    const upper = mul(chest, matrix(arm)), shoulder = plus(root, apply(chest, [side * SHOULDER.out, SHOULDER.up, 0])), elbow = plus(shoulder, apply(upper, [0, -UPPER, 0]))
    return {
      knee: [knee, .055], ankle: [ankle, .05], heel: [plus(ankle, apply(boot, [0, -.05, -.05])), .02], toes: [plus(ankle, apply(boot, [0, -.05, .16])), .02],
      shoulder: [shoulder, .07], elbow: [elbow, .04], hand: [plus(elbow, apply(mul(upper, matrix([fold, 0, 0])), [0, -FOREARM, 0])), .03],
    }
  }
  return { hips: [root, .13], head: [plus(neck, apply(mul(chest, matrix(head)), [0, .155, 0])), .14], left: limbs(1, left), right: limbs(-1, right) }
}
/** How high the lowest part of a pose is above the pitch. */
export const lowest = pose => { const { hips, head, left, right } = joints(pose); return Math.min(...[hips, head, ...Object.values(left), ...Object.values(right)].map(([place, thick]) => place[1] - thick)) }
/** The same pose resting on the pitch, whatever part of the player it rests on. */
export const resting = pose => ({ ...pose, root: [pose.root[0], pose.root[1] - lowest(pose), pose.root[2]] })

export const FRONT = [[2.75, 1.6, 3.65], [0, .78, .15], 33]
export const FOLLOW = [[2.7, 1.75, 4], [0, .72, .3], 34]
/** For a drill done low, on hands or forearms. */
export const FLOOR = [[2.5, 1.35, 2.5], [0, .3, .1], 33]

/** A player running along `path` (x for a place on the pitch), `strides` steps of the same foot to a loop of `length` metres. The
 * camera follows, so places are given from where the player is. `pace` moves t, for a drill that slows and bursts; `lead` is how far
 * into its step the left foot starts; `inside` keeps the hips that share of the way out, inside the feet; with `toes` the foot lands
 * that many degrees toes down. */
export function runner({ t, length, strides, path = () => 0, lean = 8, lift = .2, stance = .42, pace = u => u, still = () => 0, base = .9, bounce = .022, elbows = -80, lead = 0, inside = 1, toes = 0 }) {
  const u = pace(t), here = u * length, stride = length / strides, reach = stride * stance / 2
  const foot = (side, start) => {
    const phase = ((u * strides + lead + start) % 1 + 1) % 1
    // While it stands the pitch carries the foot back; then it swings forward to the next place.
    const stands = phase < stance, s = (phase - stance) / (1 - stance)
    const z = stands ? mix(reach, -reach, phase / stance) : mix(-reach, reach, ease(s))
    const height = stands ? 0 : lift * Math.sin(Math.PI * s) ** .8
    const pitch = stands ? mix(toes, toes ? 38 : 22, ease((phase / stance - .6) / .4)) : mix(38, toes || -8, ease(s * 1.2))
    const heel = toes ? .13 * Math.sin(pitch * Math.PI / 180) : pitch > 0 && stands ? pitch * .0008 : 0
    // Standing still between two runs: the feet come down side by side.
    const calm = still(t), at = mix(z, start ? -.06 : .06, calm)
    return [[path(here + at) + side * mix(.085, .11, calm), (height + heel) * (1 - calm), at], pitch * (1 - calm)]
  }
  const x = path(here), yaw = degrees(Math.atan2(path(here + .15) - path(here - .15), .3)) * .8
  const swing = Math.cos(TAU * (u * strides + lead + .02)) * (1 - .8 * still(t)), bend = path(here + .3) - 2 * path(here) + path(here - .3)
  return {
    here, x, u,
    pose: body({
      root: [x * inside, mix(base + bounce * Math.cos(2 * TAU * (u * strides + lead) + 2), .915, still(t)), 0], yaw,
      torso: [typeof lean === 'function' ? lean(t) : lean, -6 * swing, -bend * 90], head: [-4, 0, 0],
      feet: [foot(1, 0), foot(-1, .5)], arms: arms([34 * swing, 0, 12], [-34 * swing, 0, -12], mix(elbows, -25, still(t))),
    }),
  }
}
/** Things at rest on the pitch, seen by a runner at `here`: those of this loop, the one before and the ones after. */
export const passing = (places, length, here) => [-1, 0, 1, 2].flatMap(lap => places.map(([x, z]) => [x, z + lap * length - here])).filter(([, z]) => z > -5 && z < 3.1)
/** The ball a dribbler pushes ahead with each foot in turn, never nearer than the toes reach. */
export const dribbled = (run, path, strides) => {
  const z = .62 + .05 * Math.sin(2 * TAU * run.u * strides - 1)
  return { at: [path(run.here + z) - .03, BALL, z], turn: (run.here + z) / BALL }
}

