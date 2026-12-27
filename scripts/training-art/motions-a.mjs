// "วอร์มอัพป้องกันบาดเจ็บ", 10 to 13 years (a1 to a7).
import { BALL, FLOOR, FOLLOW, FRONT, TAU, arc, arms, between, body, ease, joints, mix, passing, resting, runner, through, turned } from './body.mjs'

// A jog that stops dead, stands, and goes on in another direction.
const JOG = 5.2
const stopAndGo = u => through(u, [[0, 0], [.46, .5], [.62, .5], [1, 1]])
const bends = z => .45 * Math.sin(TAU * z / JOG)
function reactJog(t) {
  const still = u => through(u, [[.36, 0], [.44, 1], [.62, 1], [.7, 0]])
  const run = runner({ t, length: JOG, strides: 4, path: bends, lean: u => 7 * (1 - still(u)), lift: .16, pace: stopAndGo, still })
  return { camera: FOLLOW, line: 'beside', tile: JOG, rolled: run.here, cones: passing([[-.9, JOG * .25], [.9, JOG * .75]], JOG, run.here), players: [run.pose] }
}

// From one leg to the other, sideways, and still on it before the next.
function skaterHops(t) {
  const half = t < .5 ? 0 : 1, u = t * 2 - half, s = half ? 1 : -1, air = Math.min(1, Math.max(0, (u - .5) / .34)), fly = u > .5 && u < .84
  const x = mix(s * .42, -s * .42, air), up = fly ? .16 * arc(air) : 0, push = through(u, [[0, .07], [.1, .11], [.3, .04], [.46, .12], [.55, 0], [.84, 0], [1, .07]])
  // The standing foot stays; the other one hangs behind it and is the one that lands.
  const stand = [[fly || u >= .84 ? mix(s * .42, -s * .18, between(u, .5, .84)) : s * .42, u > .5 ? .2 * between(u, .5, .7) : 0, u > .5 ? -.32 * between(u, .55, .84) : 0], u > .5 ? 40 * between(u, .5, .65) : 0]
  const land = [[mix(s * .18, -s * .42, between(u, .46, .84)), .2 * (1 - between(u, .62, .84)), -.32 * (1 - between(u, .46, .8))], 40 * (1 - between(u, .5, .8))]
  const sway = mix(s, -s, between(u, .4, .9))
  return {
    camera: [[2.4, 1.6, 4.3], [0, .74, 0], 33],
    players: [body({ root: [x * .86, .88 - push + up, -.04], torso: [16 + push * 60, 0, sway * 7], head: [-8, 0, 0], feet: s > 0 ? [stand, land] : [land, stand], arms: arms([-20 - 25 * sway, 0, 34], [-20 + 25 * sway, 0, -34], -55) })],
  }
}

// The ball goes round the waist from hand to hand; the hands meet in front and behind.
function ballRound(t) {
  const half = t < .5 ? 0 : 1, u = (t * 4) % 1, s = half ? -1 : 1, circle = turn => [.31 * Math.sin(TAU * turn), 1.03, .05 + .29 * Math.cos(TAU * turn)]
  const [x, y, z] = circle(u)
  const hand = side => { const turn = side > 0 ? (u < .5 ? u : 1 - u) : (u < .5 ? -u : u), [a, b, c] = circle(turn); return [[a * 1.12 + side * .09, b - .02, c * 1.02], -25] }
  // Both feet are down for the moment the legs change.
  const v = t * 2 % 1, down = v > .92 ? ease((v - .92) / .08) : v < .08 ? 1 - ease(v / .08) : 0
  const lifted = [[-s * .11, .3 * (1 - down), .2 * (1 - down)], 12 * (1 - down)], stand = [[s * mix(.07, .11, down), 0, 0]]
  return { camera: FRONT, balls: [{ at: [x, y, z], turn: t * TAU }], players: [body({ root: [s * .03 * (1 - down), .9, 0], torso: [2, 0, 0], head: [10, 0, 0], feet: s > 0 ? [stand, lifted] : [lifted, stand], hands: [hand(1), hand(-1)] })] }
}

// Straight arms, straight body; the ball is rolled from one hand to the other and back.
const PLANK = { root: [0, .47, -.25], turn: [78, 0, 0] }
function ballPlank(t) {
  const x = .15 * Math.cos(TAU * t), hands = .3, z = .28
  const push = side => Math.max(0, Math.cos(TAU * (t - (side > 0 ? .04 : .54)))) ** 6
  const hand = side => [[side * (hands - .06 * push(side)), .05 + .05 * push(side), z + .02], 0]
  return { camera: FLOOR, balls: [{ at: [x, BALL, z + .06], turn: x / BALL }], players: [body({ ...PLANK, root: [.03 * -Math.cos(TAU * t), PLANK.root[1], PLANK.root[2]], head: [-14, 0, 0], feet: [[[.12, .1, -1.06], 82], [[-.12, .1, -1.06], 82]], hands: [hand(1), hand(-1)] })] }
}

// Short hops forward on one leg, still after each: five on the left, five on the right (two of each here).
const HOP = .62
function legHops(t) {
  const HOPS = 4, k = Math.floor(t * HOPS), u = t * HOPS - k, air = Math.min(1, Math.max(0, (u - .5) / .32)), here = (k + air) * HOP, fly = u > .5 && u < .82
  const up = fly ? .13 * arc(air) : 0, sink = through(u, [[0, .05], [.12, .1], [.3, .04], [.46, .11], [.55, 0], [.82, 0], [1, .05]])
  const side = k < 2 ? 1 : -1, change = k % 2 ? between(u, .5, .82) : 0, foot = s => {
    const works = s === side ? 1 - change : change
    return [[s * mix(.12, .05, works), mix(.34, 0, works) + up, mix(-.26, 0, works)], mix(55, fly ? 14 : 0, works)]
  }
  const swing = through(u, [[0, 10], [.12, 20], [.44, 28], [.66, -45], [.82, -15], [1, 10]])
  return { camera: FOLLOW, line: 'beside', tile: HOPS * HOP, rolled: here, cones: passing([[-.6, 0], [.6, 0], [-.6, HOP * 2], [.6, HOP * 2]], HOPS * HOP, here), players: [body({ root: [side * .03 * (1 - 2 * change), .9 - sink + up, -.02], torso: [10 + sink * 130, 0, 0], head: [-8, 0, 0], feet: [foot(1), foot(-1)], arms: arms([swing, 0, 20], [swing, 0, -20], -50) })] }
}

// On hands and feet, the knees out and off the ground: the opposite hand and foot step together.
function spiderCrawl(t) {
  const STEP = .56, here = t * STEP * 2, root = [0, .5, -.12]
  const place = (start, x, z) => { const phase = (t * 2 + start) % 1, stands = phase < .6, s = (phase - .6) / .4; return [x, stands ? 0 : .1 * Math.sin(Math.PI * s), z + (stands ? mix(.18, -.156, phase / .6) : mix(-.156, .18, ease(s)))] }
  const foot = (side, start) => { const [x, y, z] = place(start, side * .34, -.62); return [[x, y + .06, z], 45, 78] }
  const hand = (side, start) => { const [x, y, z] = place(start, side * .3, .42); return [[x, y + .05, z], 18] }
  return { camera: FLOOR, line: 'beside', tile: STEP * 2, rolled: here, players: [body({ root, turn: [88, 0, 0], torso: [0, 0, 4 * Math.sin(TAU * t * 2)], head: [-36, 0, 0], feet: [foot(1, 0), foot(-1, .5)], hands: [hand(1, .5), hand(-1, 0)] })] }
}

// Kneeling on soft ground: over to the side with the arms folded in, a roll across the shoulders, up on the knees and on
// to the feet. The player always rests on the pitch with whatever is lowest.
function safeFall(t) {
  const over = between(t, .1, .28), roll = between(t, .28, .48), up = between(t, .5, .66), low = Math.min(over, 1 - up), step = between(t, .68, .78), stand = between(t, .78, .93)
  // Down on the left side, across the back, up from the right side, now facing the other way.
  const turn = turned([0, 0, -82 * over], [-180 * roll, 0, 0], [0, 0, 98 * up])
  const fold = mix(.4, 1, Math.max(low, between(t, .02, .1))) * (1 - .8 * stand)
  const kneel = side => ({ turn: [mix(-4, -62, low), 0, side * 5], knee: mix(86, 108, low), ankle: mix(78, 50, low) })
  const rise = (from, way) => ({ turn: [mix(from.turn[0], 0, way), 0, mix(from.turn[2], 0, way)], knee: mix(from.knee, 0, way), ankle: mix(from.ankle, 0, way) })
  // One foot is set down in front, and the player stands up over it.
  const front = { turn: [mix(-4, -96, step), 0, -5], knee: mix(86, 96, step) + 38 * Math.sin(Math.PI * step), ankle: mix(78, 0, between(step, 0, .6)) }
  const pose = resting(body({
    root: [mix(-.55, .1, over) + .1 * roll + .25 * up, 0, 0], turn, torso: [mix(4, 26, low) * (1 - stand), 0, 0], head: [mix(0, 26, low), 0, 0], feet: [rise(kneel(1), stand), rise(up < 1 ? kneel(-1) : front, stand)],
    arms: arms([-58 * fold, -18 * fold, -12 * fold + 14 * (1 - fold)], [-58 * fold, 18 * fold, 12 * fold - 14 * (1 - fold)], -112 * fold - 10),
  }))
  if (stand) pose.root[2] = -.38 - joints({ ...pose, root: [0, 0, 0] }).right.ankle[0][2]
  return { camera: [[2.3, 1.75, 4.2], [.12, .62, -.05], 34], players: [pose] }
}

export const A = {
  'a1-react-jog': { seconds: 4.4, still: .2, at: reactJog },
  'a2-skater-hops': { seconds: 3.2, still: .1, at: skaterHops },
  'a3-single-leg-ball': { seconds: 5, still: .25, at: ballRound },
  'a4-pushup-ball': { seconds: 3, still: .1, at: ballPlank },
  'a5-single-leg-hops': { seconds: 3.8, still: .14, at: legHops },
  'a6-spider-crawl': { seconds: 2.4, still: .1, at: spiderCrawl },
  'a7-falling': { seconds: 4.8, still: .22, cut: true, at: safeFall },
}
