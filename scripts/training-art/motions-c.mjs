// "วอร์มอัพป้องกันบาดเจ็บ (เยาวชน)", 14 to 17 years (c1 to c13).
import { FLOOR, FOLLOW, FRONT, HIP, SHIN, SOLE, TAU, THIGH, arc, arms, between, body, ease, leg, matrix, mix, passing, runner, through } from './body.mjs'

const JOG = 4.4
function jog(t) {
  const run = runner({ t, length: JOG, strides: 4, lean: 6, lift: .16 })
  return { camera: FOLLOW, line: 'beside', tile: JOG, rolled: run.here, players: [run.pose] }
}

// One knee comes up in front and opens to the side; the other comes up at the side and closes to the front.
function hipCircles(t) {
  const half = t < .5 ? 0 : 1, s = half ? -1 : 1, u = half ? 2 - t * 2 : t * 2
  const up = through(u, [[.05, 0], [.3, 1], [.7, 1], [.95, 0]]), out = through(u, [[.3, 0], [.55, 1], [.74, 1], [.95, .6]])
  const root = [s * -.05 * Math.sin(Math.PI * u), .905, 0], stand = [[-s * .09, 0, 0]], down = leg(s, root, [0, 0, 0], matrix([0, 0, 0]), [s * .09, 0, 0])
  const raised = { turn: [mix(down.turn[0], -84, up), 0, mix(down.turn[2], s * (2 + 52 * out), up)], knee: mix(down.knee, 92, up), ankle: mix(down.ankle, 0, up) }
  return { camera: FRONT, players: [body({ root, torso: [2, s * 8 * out * up, 0], feet: s > 0 ? [raised, stand] : [stand, raised], arms: arms([0, 0, 42], [0, 0, -42], -40) })] }
}

// Fast to the cone with long strides, then back with small steps, upright.
const RUN = 3.4
function forwardBack(t) {
  const out = t < .36, pace = u => through(u, [[0, 0], [.32, 1], [.4, 1], [.94, 0], [1, 0]])
  const still = u => Math.max(through(u, [[.28, 0], [.34, 1], [.38, 1], [.44, 0]]), through(u, [[.9, 0], [.95, 1]]), through(u, [[0, 1], [.07, 0]]))
  const run = runner({ t, length: RUN, strides: out ? 3 : 6, lean: u => 16 * through(u, [[0, 0], [.08, 1], [.26, .7], [.33, -.2], [.4, 0], [1, 0]]), lift: out ? .2 : .1, pace, still })
  return { camera: FOLLOW, line: 'beside', tile: 5.3, rolled: run.here, cones: [[-.6, -.25 - run.here], [.6, -.25 - run.here], [-.6, RUN + .25 - run.here], [.6, RUN + .25 - run.here]].filter(([, z]) => z < 2.9), players: [run.pose] }
}

// On the forearms, straight from head to heel: only the breath moves.
function plank(t) {
  const breath = .006 * Math.sin(TAU * t)
  return { camera: FLOOR, players: [body({ root: [0, .285 + breath, -.25], turn: [86, 0, 0], head: [-6, 0, 0], feet: [[[.1, .1, -1.08], 84], [[-.1, .1, -1.08], 84]], hands: [[[.2, .05, .53]], [[-.2, .05, .53]]] })] }
}

// Down on the hip, up into one straight line on the forearm, and held.
function sidePlank(t) {
  const up = through(t, [[0, 0], [.22, 1], [.72, 1], [1, 0]]), y = mix(.2, .4, up), lean = mix(-62, -73, up)
  return {
    camera: [[2.1, 1.35, 3.6], [.08, .36, 0], 32],
    players: [body({ root: [0, y, 0], turn: [0, 0, lean], torso: [0, 0, mix(16, 0, up)], head: [0, 0, 6], feet: [[[-.83, -.03, 0], 0], [[-.83, .08, .02], 0]], hands: [[[.52, .05, .3]], null], arms: [null, { arm: [-6, 0, -38], elbow: -78 }] })],
  }
}

// One leg, the ball held out in both hands and carried slowly from side to side.
function oneLegHold(t) {
  const half = t < .5 ? 0 : 1, u = t * 2 - half, s = half ? -1 : 1, x = .3 * Math.sin(TAU * u), down = Math.max(1 - ease(u / .1), ease((u - .9) / .1)), ball = [x, 1.12, .43 - Math.abs(x) * .25]
  const free = [[-s * .12, .24 * (1 - down), -.2 * (1 - down)], 40 * (1 - down)], stand = [[s * mix(.05, .11, down), 0, 0]]
  return { camera: FRONT, balls: [{ at: ball, turn: x * 2 }], players: [body({ root: [s * .03 * (1 - down), .885, -.03], torso: [6, x * 70, 0], head: [4, 0, 0], feet: s > 0 ? [stand, free] : [free, stand], hands: [[[ball[0] + .12, ball[1] - .02, ball[2]], 20], [[ball[0] - .12, ball[1] - .02, ball[2]], 20]] })] }
}

// Slowly down with the knees over the toes, up, and on to the toes.
export function squat(t, toes = true) {
  const q = through(t, [[0, 0], [.34, 1], [.42, 1], [.68, 0]]), rise = toes ? through(t, [[.68, 0], [.8, 1], [.88, 1], [1, 0]]) : 0
  const angle = 84 * q * Math.PI / 180, foot = side => [[side * .15, .085 * rise, .035 * rise], 34 * rise]
  return {
    camera: [[3.3, 1.45, 2.8], [0, .82, -.06], 35],
    players: [body({ root: [0, HIP.down + THIGH * Math.cos(angle) + SHIN + SOLE - .015 + .1 * rise, mix(0, -.36, q) + .03 * rise], torso: [3 + 32 * q, 0, 0], head: [-16 * q, 0, 0], feet: [foot(1), foot(-1)], arms: arms([-10 - 80 * q, 0, 8], [-10 - 80 * q, 0, -8], -12) })],
  }
}

function highJump(t) {
  const air = Math.min(1, Math.max(0, (t - .34) / .28)), fly = t > .34 && t < .62, up = fly ? .42 * arc(air) : 0
  const sink = through(t, [[0, 0], [.24, .27], [.34, 0], [.62, 0], [.72, .25], [1, 0]]), reach = through(t, [[0, 0], [.22, -.35], [.36, 1], [.56, 1], [.72, .1], [1, 0]])
  const foot = side => [[side * .13, up + (fly ? .02 : 0), 0], fly ? 40 * Math.sin(Math.PI * air) : 0]
  return {
    camera: [[2.9, 1.5, 4.3], [0, 1.08, 0], 36],
    players: [body({ root: [0, .915 - sink + up, -sink * .62], torso: [4 + sink * 130, 0, 0], head: [-sink * 60, 0, 0], feet: [foot(1), foot(-1)], arms: arms([-165 * reach, 0, 12], [-165 * reach, 0, -12], -20) })],
  }
}

const FAST = 6
function fastRuns(t) {
  const run = runner({ t, length: FAST, strides: 3, lean: 13, lift: .3, stance: .3 })
  return { camera: FOLLOW, line: 'beside', tile: FAST, rolled: run.here, players: [run.pose] }
}

// Long leaps from foot to foot with the front knee high.
const LEAP = 4.4
function bounding(t) {
  const run = runner({ t, length: LEAP, strides: 2, lean: 9, lift: .4, stance: .24, base: .97, bounce: .085, toes: 16 })
  return { camera: [[-4.4, 1.35, .9], [0, .84, .05], 32], sun: [-3.5, 7, 4], line: 'beside', tile: LEAP, rolled: run.here, players: [run.pose] }
}

// A few steps, the outside foot planted, and away at an angle; then the other side.
const CUT = 5.6
const zag = z => { const u = ((z / CUT) % 1 + 1) % 1, tip = v => v < .5 ? v * 4 - 1 : 3 - v * 4, soft = .06; return .75 * (tip((u + soft) % 1) + 2 * tip(u) + tip((u - soft + 1) % 1)) / 4 }
function plantCut(t) {
  const run = runner({ t, length: CUT, strides: 5, path: zag, lean: 13, lift: .2, stance: .4, base: .87, lead: .7, inside: .82 })
  return { camera: FOLLOW, line: 'beside', tile: CUT, rolled: run.here, cones: passing([[-1.05, 0], [1.05, CUT / 2]], CUT, run.here), players: [run.pose] }
}

// A long step, down until the back knee nearly touches, up, and the other leg.
const STEP = .78
function lunges(t) {
  const half = t < .5 ? 0 : 1, u = t * 2 - half, s = half ? -1 : 1, here = (half + through(u, [[0, 0], [.36, .5], [.62, .5], [1, 1]])) * STEP, from = half * STEP
  const low = through(u, [[.1, 0], [.4, 1], [.56, 1], [.92, 0]])
  const front = [[s * .1, .1 * Math.sin(Math.PI * between(u, 0, .3)), from + STEP * between(u, 0, .3) - here], 0]
  const back = [[-s * .1, .1 * Math.sin(Math.PI * between(u, .64, .96)) + .07 * low, from + STEP * between(u, .64, .96) - here], 48 * low]
  const swing = s * low
  return { camera: [[3.2, 1.4, 2.9], [0, .68, 0], 33], line: 'beside', tile: STEP * 2, rolled: here, players: [body({ root: [0, mix(.915, .53, low), 0], torso: [3, 0, 0], feet: s > 0 ? [front, back] : [back, front], arms: arms([30 * swing, 0, 10], [-30 * swing, 0, -10], -75) })] }
}

// Only with a coach: someone kneels behind and holds the ankles while the body leans forward in one line, slowly, and comes back.
function nordic(t) {
  const lean = 44 * through(t, [[0, 0], [.62, 1], [.72, 1], [1, 0]]), angle = lean * Math.PI / 180, hip = THIGH + HIP.down
  const root = [0, .07 + hip * Math.cos(angle), .1 + hip * Math.sin(angle)], foot = side => ({ turn: [0, 0, side * 2], knee: 90 - lean + 2, ankle: 76 })
  return {
    camera: [[-3.9, 1.35, 1.5], [0, .5, -.15], 33], sun: [-3.5, 7, 4],
    players: [
      body({ root, turn: [lean, 0, 0], head: [-lean * .3, 0, 0], feet: [foot(1), foot(-1)], arms: arms([-62, 0, 14], [-62, 0, -14], -62) }),
      body({ kit: 'blue', root: [0, .4, -.95], torso: [66, 0, 0], head: [-40, 0, 0], feet: [[[.13, .03, -1.1], 75], [[-.13, .03, -1.1], 75]], hands: [[[.11, .15, -.32], 10], [[-.11, .15, -.32], 10]] }),
    ],
  }
}

export const C = {
  'c1-jog': { seconds: 3, still: .1, at: jog },
  'c2-hip-out-in': { seconds: 4.4, still: .26, at: hipCircles },
  'c3-forward-back': { seconds: 5, still: .2, at: forwardBack },
  'c4-plank': { seconds: 3, still: 0, at: plank },
  'c5-side-plank': { seconds: 4.4, still: .4, at: sidePlank },
  'c6-single-leg-balance': { seconds: 6, still: .13, at: oneLegHold },
  'c7-squat-heel': { seconds: 4, still: .3, at: squat },
  'c8-vertical-jump': { seconds: 2.6, still: .45, at: highJump },
  'c9-runs': { seconds: 1.9, still: .1, at: fastRuns },
  'c10-bounding': { seconds: 1.8, still: .12, at: bounding },
  'c11-plant-cut': { seconds: 2.8, still: .22, at: plantCut },
  'c12-lunge': { seconds: 4.4, still: .22, at: lunges },
  'c13-nordic': { seconds: 5, still: .5, at: nordic },
}
