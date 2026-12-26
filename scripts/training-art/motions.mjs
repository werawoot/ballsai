// How each moving drill moves (render-motion.mjs draws it, player.js is the scene). A drill is one loop: at(t) is
// the whole picture for t from 0 to 1. Feet are placed where the drill puts them, on the ground or the ball, and the
// legs are worked out from there, so a standing foot does not slide. z is the way the player faces, x their left.
const TAU = Math.PI * 2
const degrees = radians => radians * 180 / Math.PI
const mix = (a, b, share) => a + (b - a) * share
const ease = share => { const s = Math.min(1, Math.max(0, share)); return s * s * (3 - 2 * s) }
/** The share of the way from `from` to `to`, eased. */
const between = (t, from, to) => ease((t - from) / (to - from))
/** Eased through [time, value] points. */
const through = (t, points) => {
  const next = points.findIndex(([time]) => time > t)
  if (next === 0) return points[0][1]
  if (next === -1) return points.at(-1)[1]
  const [[t0, a], [t1, b]] = [points[next - 1], points[next]]
  return mix(a, b, between(t, t0, t1))
}

const HIP = { out: .1, down: .05 }, THIGH = .39, SHIN = .42, SOLE = .074, BALL = .112
/** The leg whose sole is at `foot` ([x, height, z] on the pitch, `pitch` degrees toes down) for a body at `root`. */
function leg(side, root, yaw, foot, pitch = 0) {
  const turn = yaw * Math.PI / 180, dx = foot[0] - root[0], dz = foot[2] - root[2]
  const x = dx * Math.cos(turn) - dz * Math.sin(turn) - side * HIP.out
  const z = dx * Math.sin(turn) + dz * Math.cos(turn)
  const down = root[1] - HIP.down - foot[1] - SOLE
  const reach = Math.min(Math.hypot(x, down, z), THIGH + SHIN - .002)
  const knee = Math.PI - Math.acos((THIGH ** 2 + SHIN ** 2 - reach ** 2) / (2 * THIGH * SHIN))
  const along = THIGH + SHIN * Math.cos(knee), back = -SHIN * Math.sin(knee)
  const splay = Math.asin(Math.max(-1, Math.min(1, x / along)))
  const swing = Math.atan2(back, along * Math.cos(splay)) - Math.atan2(z, down)
  return { turn: [degrees(swing), 0, degrees(splay)], knee: degrees(knee), ankle: pitch - degrees(swing + knee) }
}
const arms = (left, right, elbow) => [{ arm: left, elbow }, { arm: right, elbow }]
function body({ root, yaw = 0, torso = [0, 0, 0], head = [0, 0, 0], feet: [left, right], arms: [leftArm, rightArm], ...rest }) {
  return { root, yaw, torso, head, feet: [left[0], right[0]], left: { ...leg(1, root, yaw, ...left), ...leftArm }, right: { ...leg(-1, root, yaw, ...right), ...rightArm }, ...rest }
}

const FRONT = [[2.75, 1.6, 3.65], [0, .78, .15], 33]
const FOLLOW = [[2.7, 1.75, 4], [0, .72, .3], 34]

/** A player running along `path` (x for a place on the pitch), `strides` steps of the same foot to a loop of `length` metres. The
 * camera follows, so places are given from where the player is. `pace` moves t, for a drill that slows and bursts. */
function runner({ t, length, strides, path = () => 0, lean = 8, lift = .2, stance = .42, pace = u => u }) {
  const u = pace(t), here = u * length, stride = length / strides, reach = stride * stance / 2
  const foot = (side, start) => {
    const phase = ((u * strides + start) % 1 + 1) % 1
    // While it stands the pitch carries the foot back; then it swings forward to the next place.
    const stands = phase < stance, s = (phase - stance) / (1 - stance)
    const z = stands ? mix(reach, -reach, phase / stance) : mix(-reach, reach, ease(s))
    const height = stands ? 0 : lift * Math.sin(Math.PI * s) ** .8
    const pitch = stands ? 22 * ease((phase / stance - .6) / .4) : mix(38, -8, ease(s * 1.2))
    return [[path(here + z) + side * .085, height + (pitch > 0 && stands ? pitch * .0008 : 0), z], pitch]
  }
  const x = path(here), yaw = degrees(Math.atan2(path(here + .15) - path(here - .15), .3)) * .8
  const swing = Math.cos(TAU * (u * strides + .02)), bend = path(here + .3) - 2 * path(here) + path(here - .3)
  return {
    here, x, u,
    pose: body({
      root: [x, .9 + .022 * Math.cos(2 * TAU * u * strides + 2), 0], yaw,
      torso: [lean, -6 * swing, -bend * 90], head: [-lean / 2, 0, 0],
      feet: [foot(1, 0), foot(-1, .5)], arms: arms([34 * swing, 0, 12], [-34 * swing, 0, -12], -80),
    }),
  }
}
/** Things at rest on the pitch, seen by a runner at `here`: those of this loop, the one before and the ones after. */
const passing = (places, length, here) => [-1, 0, 1, 2].flatMap(lap => places.map(([x, z]) => [x, z + lap * length - here])).filter(([, z]) => z > -5 && z < 3.1)
/** The ball a dribbler pushes ahead with each foot in turn, never nearer than the toes reach. */
const dribbled = (run, path, strides) => {
  const z = .62 + .05 * Math.sin(2 * TAU * run.u * strides - 1)
  return { at: [path(run.here + z) - .03, BALL, z], turn: (run.here + z) / BALL }
}

// Two rolls under the right sole, then four light taps on top, one foot and then the other.
function soleRolls(t) {
  const rolling = t < .5, tap = (t - .5) * 8, across = -.05
  const z = .3 + (rolling ? .1 * Math.sin(TAU * t * 4) : 0)
  const on = side => {
    if (rolling) return side < 0 ? 1 : 0
    // Taps go left, right, left, right; the last one leaves the right foot on the ball, where the roll begins.
    const step = Math.floor(tap), mine = step % 2 === (side > 0 ? 0 : 1), share = between(tap - step, 0, .55)
    return mine ? share : 1 - share
  }
  const foot = side => {
    // Up beside the ball first, then over it, and back the same way.
    const up = on(side), high = ease(up / .55), over = ease((up - .4) / .6)
    return [[mix(side * .13, across + side * .03, over), high * BALL * 2 + .05 * Math.sin(Math.PI * up), mix(-.06, z - .06, over)], up * 6]
  }
  const hop = rolling ? 0 : .03 * Math.sin(Math.PI * Math.min(1, (tap % 1) / .55))
  const sway = rolling ? Math.sin(TAU * t * 4) : Math.cos(Math.PI * tap)
  return {
    camera: FRONT, balls: [{ at: [across, BALL, z], turn: (z - .3) / BALL }],
    players: [body({ root: [.02, .895 + hop, -.03], torso: [5, 0, 0], head: [20, 0, 0], feet: [foot(1), foot(-1)], arms: arms([10 * sway, 0, 26], [-10 * sway, 0, -26], -28) })],
  }
}

const GATES = 5.2
const throughGates = z => .42 * Math.sin(TAU * z / GATES)
function coneGates(t) {
  const run = runner({ t, length: GATES, strides: 5, path: throughGates, lean: 12, lift: .15 })
  const gates = [[.42, GATES / 4], [-.42, GATES * 3 / 4]].flatMap(([x, z]) => [[x - .5, z], [x + .5, z]])
  return { camera: FOLLOW, line: 'beside', tile: GATES, rolled: run.here, cones: passing(gates, GATES, run.here), balls: [dribbled(run, throughGates, 5)], players: [{ ...run.pose, head: [14, 0, 0] }] }
}

// A pass against the wall, a first touch out to the side, and the same with the other foot.
function wallPass(t) {
  const half = t < .5 ? 0 : 1, u = t * 2 - half, foot = half ? 1 : -1, wall = 2.1
  const near = [foot * .42, .34], far = [-foot * .42, .34], hit = [foot * .15, wall - BALL], meet = [-foot * .06, .46]
  const HIT = .2, WALL = .42, MEET = .68, SET = .86
  const roll = (a, b, from, to) => { const s = Math.min(1, Math.max(0, (u - from) / (to - from))); return [mix(a[0], b[0], s), mix(a[1], b[1], s)] }
  const [x, z] = u < HIT ? near : u < WALL ? roll(near, hit, HIT, WALL) : u < MEET ? roll(hit, meet, WALL, MEET) : roll(meet, far, MEET, SET)
  const across = mix(foot * .26, -foot * .26, between(u, .62, .92))
  // The kicking foot goes back, through the ball and down; the other one meets the ball and takes it aside.
  const kick = [[u < .7 ? foot * (.26 + through(u, [[0, .1], [.1, .14], [HIT, .14], [.3, .08], [.42, .1]])) : mix(foot * .36, -foot * .16, between(u, .74, .92)), through(u, [[0, 0], [.1, .16], [HIT, .05], [.3, .2], [.42, 0], [.72, 0], [.8, .06], [.9, 0]]), through(u, [[0, -.02], [.1, -.34], [HIT, .03], [.3, .4], [.42, 0]])], through(u, [[0, 0], [.1, 35], [HIT, 0], [.3, -18], [.42, 0]])]
  const take = [[mix(foot * .16, -foot * .36, between(u, .55, .92)), through(u, [[.55, 0], [.64, .06], [MEET, .05], [.8, .05], [.92, 0]]), through(u, [[.5, 0], [MEET, .13], [.78, .06], [.95, -.02]])], 0]
  const swing = through(u, [[0, 0], [.1, 1], [.3, -1], [.45, 0]])
  const kicking = [-18 * swing, 0, foot * 22], other = [26 * swing, 0, -foot * 30]
  return {
    camera: [[3.9, 1.9, -1.9], [0, .62, .8], 36], sun: [4.5, 7, -4], wall, line: 'beside', balls: [{ at: [x, BALL, z], turn: z / BALL }],
    players: [body({ root: [across, .885, -.02], torso: [6, foot * -10 * swing, 0], head: [10, 0, 0], feet: foot > 0 ? [kick, take] : [take, kick], arms: foot > 0 ? arms(kicking, other, -30) : arms(other, kicking, -30) })],
  }
}

// Slow towards the cone, a step and a lean one way, then a burst past it on the other. Next cone, other side.
const CONES = 7.2
function feint(z) {
  const cone = CONES / 2, lap = Math.floor(z / cone), u = z / cone - lap, side = ((lap % 2) + 2) % 2 ? -1 : 1
  return side * through(u, [[0, 0], [.17, 0], [.36, .24], [.6, -.44], [.78, -.36], [1, 0]])
}
function fakeAndGo(t) {
  const pace = u => u + .29 / TAU * (Math.sin(TAU * 2 * u + 2.4) - Math.sin(2.4))
  const run = runner({ t, length: CONES, strides: 6, path: feint, lean: 14, lift: .16, pace })
  return { camera: FOLLOW, line: 'beside', tile: CONES, rolled: run.here, cones: passing([[0, CONES * .3], [0, CONES * .8]], CONES, run.here), balls: [dribbled(run, feint, 6)], players: [{ ...run.pose, head: [10, 0, 0] }] }
}

// Waits on one knee, gets up on the signal and sprints out of the picture; then waits again.
function reactionStart(t) {
  const WAIT = .3, UP = .46, still = t < WAIT, start = -1.1
  const run = Math.max(0, (t - WAIT) / (1 - WAIT)), gone = 4.3 * run ** 1.75, z = start + gone, stride = 1.7
  const up = between(t, WAIT, UP), base = mix(.52, .88, up)
  const foot = (side, first) => {
    // Places on the pitch are kept while a foot stands on them, then it goes to the next one.
    const places = [first, ...Array.from({ length: 6 }, (_, i) => (side < 0 ? .75 : 1.5) + i * stride)]
    const leave = i => i === 0 ? (side < 0 ? .12 : .55) : places[i] + .42, land = i => places[i] - .34
    let i = 0
    while (i < places.length - 1 && gone >= land(i + 1)) i++
    if (gone <= leave(i)) return [[side * .09, 0, start + places[i]], i === 0 && side < 0 ? mix(62, 40, up) : 24 * between(gone, places[i], leave(i))]
    const s = (gone - leave(i)) / (land(i + 1) - leave(i))
    return [[side * .09, .3 * Math.sin(Math.PI * Math.min(1, s)), start + mix(places[i], places[i + 1], ease(s))], mix(45, -5, ease(s))]
  }
  const left = foot(1, .26), right = foot(-1, -.4)
  if (right[0][1] === 0 && gone < .12) right[0][1] = .1 * (1 - up) + .05 * up
  const swing = Math.cos(TAU * (gone - 1.5) / stride) * up
  return {
    camera: [[-4.6, 1.35, .8], [0, .72, .3], 34], sun: [-3.5, 7, 4], line: 'beside',
    players: [body({ root: [0, base, z], torso: [mix(6, 26, up) - 10 * between(t, .6, 1), 0, 0], head: [still ? 0 : -12 * up, 0, 0], feet: [left, right], arms: arms([mix(-28, 45 * swing, up), 0, 10], [mix(-10, -45 * swing, up), 0, -10], mix(-50, -88, up)) })],
  }
}

const SLALOM = 5.6
const slalom = z => -.44 * Math.cos(TAU * z / SLALOM)
function zigzag(t) {
  const run = runner({ t, length: SLALOM, strides: 4, path: slalom, lean: 14, lift: .26, stance: .36 })
  return { camera: FOLLOW, line: 'beside', tile: SLALOM, rolled: run.here, cones: passing([[0, 0], [0, SLALOM / 2]], SLALOM, run.here), players: [run.pose] }
}

// Small hops on both feet: forward, to the side, back and to the other side.
function lowHops(t) {
  const corners = [[-.2, -.12], [-.2, .26], [.2, .26], [.2, -.12]], hop = Math.floor(t * 4), u = t * 4 - hop
  const from = corners[hop], to = corners[(hop + 1) % 4], air = Math.min(1, Math.max(0, (u - .3) / .5)), fly = u > .3 && u < .8
  const x = mix(from[0], to[0], air), z = mix(from[1], to[1], air), up = fly ? .13 * 4 * air * (1 - air) : 0
  const bend = through(u, [[0, .06], [.12, .1], [.3, 0], [.8, 0], [1, .06]])
  const foot = side => [[x + side * .085, up, z], fly ? 28 * Math.sin(Math.PI * air) : 0]
  const swing = through(u, [[0, 16], [.12, 24], [.45, -26], [.8, 0], [1, 16]])
  return {
    camera: FRONT,
    players: [body({ root: [x, .915 - bend + up * .9, z - .02 - bend * .4], torso: [6 + bend * 160, 0, 0], head: [-4, 0, 0], feet: [foot(1), foot(-1)], arms: arms([swing, 0, 14], [swing, 0, -14], -55) })],
  }
}

// One touch on each thigh.
function juggling(t) {
  const half = t < .5 ? 0 : 1, u = t * 2 - half, side = half ? 1 : -1
  const high = 4 * u * (1 - u), lifted = { [side]: Math.max(0, 1 - u / .42), [-side]: Math.max(0, 1 - (1 - u) / .42) }
  const root = [0, .9, 0]
  const one = s => {
    const up = ease(lifted[s]), stand = leg(s, root, 0, [s * .1, 0, 0])
    return { turn: [mix(stand.turn[0], -74, up), 0, mix(stand.turn[2], -s * 2, up)], knee: mix(stand.knee, 68, up), ankle: mix(stand.ankle, 24, up) }
  }
  const pose = body({ root, torso: [2, 0, 0], head: [24 - 28 * high, 0, 0], feet: [[[.1, 0, 0]], [[-.1, 0, 0]]], arms: arms([-8 * lifted[1], 0, 36], [-8 * lifted[-1], 0, -36], -30) })
  Object.assign(pose.left, one(1)); Object.assign(pose.right, one(-1))
  return { camera: [FRONT[0], [0, .85, .15], 34], balls: [{ at: [mix(side * .11, -side * .11, u), 1.0 + .46 * high, .3], turn: t * TAU }], players: [pose] }
}

// One against one, each with a goal of two cones behind: the dribbler goes one way and then the other, and the
// defender goes along to stay between the ball and the goal.
function smallGame(t) {
  const STEPS = 5, across = u => .36 * Math.sin(TAU * u)
  // A foot stands where the body will be over it, then steps to the next such place.
  const foot = (side, start, place, z) => {
    const k = Math.floor(t * STEPS + start), s = between(t * STEPS + start - k, .5, 1), stood = (k + .25 - start) / STEPS
    return [mix(place(stood), place(stood + 1 / STEPS), s) + side * .13, .07 * Math.sin(Math.PI * s), z]
  }
  // The outside foot reaches forward and takes the ball back the other way.
  const touch = (side, at) => { const [x, up, z] = foot(side, side > 0 ? 0 : .5, across, 0), reach = Math.max(0, Math.cos(TAU * (t - at))) ** 14; return [[x, Math.max(up, .05 * reach), z + .16 * reach], -8 * reach] }
  const follow = u => .8 * across(u - .06), x = across(t), rival = follow(t), lean = Math.cos(TAU * t)
  return {
    camera: [[4.2, 2, 2.5], [0, .62, .75], 35], line: 'none', cones: [[-.6, 2.5], [.6, 2.5], [-.6, -1.1], [.6, -1.1]],
    balls: [{ at: [1.15 * across(t + .02), BALL, .5], turn: 1.15 * across(t) / BALL }],
    players: [
      body({ root: [x, .87, 0], torso: [14, 0, -9 * lean], head: [6, 0, 0], feet: [touch(1, .25), touch(-1, .75)], arms: arms([-14 * lean, 0, 34], [14 * lean, 0, -34], -45) }),
      body({ kit: 'blue', root: [rival, .82, 1.5], yaw: 180, torso: [20, 0, 6 * lean], head: [-10, 0, 0], feet: [[foot(-1, 0, follow, 1.5), 0], [foot(1, .5, follow, 1.5), 0]], arms: arms([-20, 0, 40], [-20, 0, -40], -40) }),
    ],
  }
}

/** `seconds` for one loop; `still` is the moment the loop starts from and the still picture shows. */
export const MOTIONS = {
  'b1-sole-rolls': { seconds: 4, still: .06, at: soleRolls },
  'b2-cone-gates': { seconds: 3.4, still: .1, at: coneGates },
  'b3-wall-pass': { seconds: 4, still: .12, at: wallPass },
  'b4-fake-and-go': { seconds: 4.4, still: .12, at: fakeAndGo },
  'b5-reaction-start': { seconds: 3, still: .42, at: reactionStart },
  'b6-zigzag': { seconds: 2.6, still: .1, at: zigzag },
  'b7-low-hops': { seconds: 2.4, still: .13, at: lowHops },
  'b8-juggling': { seconds: 1.7, still: .02, at: juggling },
  'b9-small-game': { seconds: 2.8, still: .2, at: smallGame },
}
