// "เทคนิคในเกม + ความเร็ว/ความแข็งแรง", 14 to 17 years (d1 to d9).
import { BALL, FOLLOW, TAU, arms, between, body, dribbled, mix, passing, runner, through } from './body.mjs'
import { FLOOR } from './motions-a.mjs'
import { feint, reactionStart, slowThenFast, wallPass } from './motions-b.mjs'
import { squat } from './motions-c.mjs'

// The wall gives the pass back; the body opens and the first touch goes away to the side.
const halfTurn = t => wallPass(t, { open: 58 })
// Between passes the player looks over a shoulder and names the colour of a cone.
const scanPass = t => wallPass(t, { look: 68, cones: [[-1.5, -.6, '#2b62e3'], [.35, -1.5, '#f4c20d'], [-1.9, .5, '#ff6a13']] })

// At a gate of two cones: a feint, a change of pace, and through.
const GATE = 7.2
function gate(t) {
  const run = runner({ t, length: GATE, strides: 6, path: feint, lean: 14, lift: .16, pace: slowThenFast })
  const gates = [[feint(GATE * .32), GATE * .32], [feint(GATE * .82), GATE * .82]].flatMap(([x, z]) => [[x - .5, z], [x + .5, z]])
  return { camera: FOLLOW, line: 'beside', tile: GATE, rolled: run.here, cones: passing(gates, GATE, run.here), balls: [dribbled(run, feint, 6)], players: [run.pose] }
}

// Two steps and a shot between the cones with the right foot, then with the left. Each half starts with a new ball.
function striking(t) {
  const half = t < .5 ? 0 : 1, u = t * 2 - half, s = half ? 1 : -1, HIT = .44, gone = Math.max(0, u - HIT) / (1 - HIT), spot = [s * .16, .3]
  const ball = u < HIT ? [spot[0], BALL, spot[1]] : [mix(spot[0], 0, gone), BALL + .5 * Math.sin(Math.PI * Math.min(1, gone * 1.15)) * .7, spot[1] + 8.4 * gone]
  const come = between(u, .04, .4), back = between(u, .8, 1), z = mix(mix(-.62, -.02, come), -.62, back), step = (from, to) => between(u, from, to)
  // The other foot is planted beside the ball; the kicking foot goes back, through and on.
  const plant = [[-s * .1, .1 * Math.sin(Math.PI * step(.16, .34)) + .08 * Math.sin(Math.PI * back), mix(mix(-.62, .24, step(.16, .34)), -.62, back)], 0]
  const kick = [[s * .15, through(u, [[.02, 0], [.12, .08], [.2, 0], [.34, .34], [HIT, .05], [.58, .42], [.76, .03], [.8, 0], [.9, .07], [1, 0]]), through(u, [[.02, -.62], [.2, -.34], [.34, -.52], [HIT, -.01], [.58, .62], [.78, .16], [1, -.62]])], through(u, [[.18, 0], [.34, 62], [HIT, 22], [.58, -14], [.76, 0]])]
  const swing = through(u, [[.1, 0], [.34, 1], [.58, -1], [.8, 0]])
  const with_ = [-26 * swing, 0, s * 26], against = [40 * swing, 0, -s * 52]
  return {
    camera: [[2.9, 1.85, -3.3], [.05, .68, 1.1], 38], sun: [4.5, 7, -4], line: 'none', cones: [[-.75, 4.6], [.75, 4.6]], balls: [{ at: ball, turn: ball[2] / BALL }],
    players: [body({ root: [0, .88 + .03 * Math.sin(Math.PI * come), z], torso: [mix(6, 14, come) - 8 * Math.max(0, swing), s * 16 * swing, 0], head: [12 - 16 * between(u, .5, .7), 0, 0], feet: s > 0 ? [kick, plant] : [plant, kick], arms: s > 0 ? arms(with_, against, -25) : arms(against, with_, -25) })],
  }
}

const acceleration = t => reactionStart(t, .8)

// From the middle cone to one side, back past it to the other side, and to the middle again.
const LANE = 1.25
function shuttle(t) {
  const REACH = LANE - .2, STRIDES = 5, u = t
  const across = v => through(v, [[0, 0], [.23, REACH], [.27, REACH], [.73, -REACH], [.77, -REACH], [1, 0]])
  const heading = through(u, [[.2, 90], [.3, -90], [.7, -90], [.8, 90]]), side = Math.sign(heading) || 1
  const low = Math.max(0, 1 - Math.abs(u - .25) / .08, 1 - Math.abs(u - .75) / .08), x = across(u)
  // Feet stand on the pitch and step on to where the body will be.
  const foot = (s, start) => { const k = Math.floor(u * STRIDES * 2 + start), part = u * STRIDES * 2 + start - k, v = between(part, .45, 1), at = n => across(Math.min(1, Math.max(0, (n + .22 - start + 1e-9) / (STRIDES * 2)))) ; return [[mix(at(k), at(k + 1), v), (.05 + .16 * (1 - low)) * Math.sin(Math.PI * v), -side * s * .09 * -1], 26 * Math.sin(Math.PI * v)] }
  const swing = Math.cos(TAU * u * STRIDES)
  return {
    camera: [[0, 1.9, 5], [0, .62, 0], 34], line: 'none', cones: [[-LANE - .1, .12], [0, -.45], [LANE + .1, .12]],
    players: [body({ root: [x * .97, .88 - .16 * low, 0], yaw: heading, torso: [16 + 14 * low, 0, 0], head: [-10, 0, 0], feet: [foot(1, 0), foot(-1, .5)], arms: arms([38 * swing, 0, 12], [-38 * swing, 0, -12], -80) })],
  }
}

// Two of the circuit: a squat, then a press-up.
function circuit(t) {
  if (t < .5) return squat(t * 2 * .68, false)
  const u = t * 2 - 1, down = through(u, [[.06, 0], [.45, 1], [.52, 1], [.92, 0]])
  return { camera: FLOOR, players: [body({ root: [0, mix(.47, .24, down), -.25], turn: [mix(78, 87, down), 0, 0], head: [-10, 0, 0], feet: [[[.1, .1, -1.06], 82], [[-.1, .1, -1.06], 82]], hands: [[[.3, .05, .28], 45], [[-.3, .05, .28], 45]] })] }
}

// Round one cone after another, the ball close to the foot.
const WEAVE = 5.2
const weave = z => -.5 * Math.cos(TAU * z / WEAVE)
function variedDribble(t) {
  const run = runner({ t, length: WEAVE, strides: 6, path: weave, lean: 13, lift: .13 })
  return { camera: FOLLOW, line: 'beside', tile: WEAVE, rolled: run.here, cones: passing([[0, 0], [0, WEAVE / 2]], WEAVE, run.here), balls: [dribbled(run, weave, 6)], players: [run.pose] }
}

// Two against two: a pass across, a pass back, and the defenders go with the ball.
function twoAgainstTwo(t) {
  const [left, right] = [.78, -.78], ball = through(t, [[.1, left - .1], [.34, right + .1], [.6, right + .1], [.84, left - .1]]), has = side => side > 0 ? t < .1 || t > .8 : t > .3 && t < .6
  const shuffle = (place, z, start) => (side, facing) => {
    const STEPS = 5, k = Math.floor(t * STEPS + start), v = between(t * STEPS + start - k, .5, 1), at = n => place((n + .25 - start) / STEPS)
    return [[mix(at(k), at(k + 1), v) + side * .14 * facing, .05 * Math.sin(Math.PI * v), z]]
  }
  const attacker = side => {
    const x = side * .78, kick = Math.max(0, 1 - Math.abs(t - (side > 0 ? .1 : .6)) / .1), take = Math.max(0, 1 - Math.abs(t - (side > 0 ? .84 : .34)) / .1), foot = s => [[x + s * .12, .06 * (s === -side ? Math.max(kick, take) : 0), s === -side ? .1 * kick + .06 * take : 0]]
    return body({ root: [x, .89, -.02], yaw: -side * 24, torso: [10, 0, 0], head: [has(side) ? 16 : 4, 0, 0], feet: [foot(1), foot(-1)], arms: arms([-14, 0, 32], [-14, 0, -32], -45) })
  }
  const defender = side => {
    const place = v => { const w = ((v % 1) + 1) % 1; return side * .62 + .3 * through(w, [[.1, 1], [.4, -1], [.6, -1], [.9, 1]]) }, step = shuffle(place, 1.5, side > 0 ? 0 : .5)
    return body({ kit: 'blue', root: [place(t), .83, 1.5], yaw: 180, torso: [18, 0, 0], head: [-8, 0, 0], feet: [step(1, -1), step(-1, -1)], arms: arms([-18, 0, 40], [-18, 0, -40], -40) })
  }
  return { camera: [[4.5, 2.5, .5], [0, .5, .72], 36], line: 'none', cones: [[-.6, 2.6], [.6, 2.6], [-.6, -1.2], [.6, -1.2]], balls: [{ at: [ball, BALL, .5], turn: ball / BALL }], players: [attacker(1), attacker(-1), defender(1), defender(-1)] }
}

export const D = {
  'd1-half-turn': { seconds: 4.4, still: .36, at: halfTurn },
  'd2-scan-pass': { seconds: 5, still: .47, at: scanPass },
  'd3-1v1-gate': { seconds: 4.4, still: .12, at: gate },
  'd4-striking': { seconds: 4.4, still: .19, cut: true, at: striking },
  'd5-acceleration': { seconds: 2.8, still: .44, cut: true, at: acceleration },
  'd6-shuttle': { seconds: 3.6, still: .1, at: shuttle },
  'd7-bodyweight': { seconds: 5.2, still: .16, cut: true, at: circuit },
  'd8-varied-dribble': { seconds: 3.6, still: .1, at: variedDribble },
  'd9-small-game': { seconds: 3.4, still: .04, at: twoAgainstTwo },
}
