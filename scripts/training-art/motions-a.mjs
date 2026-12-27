// "วอร์มอัพป้องกันบาดเจ็บ", 10 to 13 years (a1 to a7).
import { BALL, FOLLOW, FRONT, TAU, arms, between, body, ease, mix, passing, runner, through, turned } from './body.mjs'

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
  const x = mix(s * .42, -s * .42, air), up = fly ? .16 * 4 * air * (1 - air) : 0, push = through(u, [[0, .07], [.1, .11], [.3, .04], [.46, .12], [.55, 0], [.84, 0], [1, .07]])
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
export const PLANK = { root: [0, .47, -.25], turn: [78, 0, 0] }
export const FLOOR = [[2.5, 1.35, 2.5], [0, .3, .1], 33]
function ballPlank(t) {
  const x = .15 * Math.cos(TAU * t), hands = .3, z = .28
  const push = side => Math.max(0, Math.cos(TAU * (t - (side > 0 ? .04 : .54)))) ** 6
  const hand = side => [[side * (hands - .06 * push(side)), .05 + .05 * push(side), z + .02], 0]
  return { camera: FLOOR, balls: [{ at: [x, BALL, z + .06], turn: x / BALL }], players: [body({ ...PLANK, root: [.03 * -Math.cos(TAU * t), PLANK.root[1], PLANK.root[2]], head: [-14, 0, 0], feet: [[[.12, .1, -1.06], 82], [[-.12, .1, -1.06], 82]], hands: [hand(1), hand(-1)] })] }
}

// Short hops forward on one leg, still after each: five on the left, five on the right (one of each here).
const HOP = .62
function legHops(t) {
  const HOPS = 4, k = Math.floor(t * HOPS), u = t * HOPS - k, air = Math.min(1, Math.max(0, (u - .5) / .32)), here = (k + air) * HOP, fly = u > .5 && u < .82
  const up = fly ? .13 * 4 * air * (1 - air) : 0, sink = through(u, [[0, .05], [.12, .1], [.3, .04], [.46, .11], [.55, 0], [.82, 0], [1, .05]])
  const side = k < 2 ? 1 : -1, change = k % 2 ? between(u, .5, .82) : 0, foot = s => {
    const works = s === side ? 1 - change : change
    return [[s * mix(.12, .05, works), mix(.34, 0, works) + up, mix(-.26, 0, works)], mix(55, fly ? 14 : 0, works)]
  }
  const swing = through(u, [[0, 10], [.12, 20], [.44, 28], [.66, -45], [.82, -15], [1, 10]])
  return { camera: FOLLOW, line: 'beside', tile: HOPS * HOP, rolled: here, cones: passing([[-.6, 0], [.6, 0], [-.6, HOP * 2], [.6, HOP * 2]], HOPS * HOP, here), players: [body({ root: [side * .03 * (1 - 2 * change), .9 - sink + up, -.02], torso: [10 + sink * 130, 0, 0], head: [-8, 0, 0], feet: [foot(1), foot(-1)], arms: arms([swing, 0, 20], [swing, 0, -20], -50) })] }
}

// On hands and feet, hips low: the opposite hand and foot step together.
function spiderCrawl(t) {
  const STEP = .62, here = t * STEP * 2, root = [0, .43, -.12]
  const place = (start, x, z) => { const phase = (t * 2 + start) % 1, stands = phase < .6, s = (phase - .6) / .4; return [x, stands ? 0 : .1 * Math.sin(Math.PI * s), z + (stands ? mix(.22, -.15, phase / .6) : mix(-.15, .22, ease(s)))] }
  const foot = (side, start) => { const [x, y, z] = place(start, side * .36, -.58); return [[x, y + .06, z], 45, 48] }
  const hand = (side, start) => { const [x, y, z] = place(start, side * .32, .42); return [[x, y + .05, z], 18] }
  return { camera: FLOOR, line: 'beside', tile: STEP * 2, rolled: here, players: [body({ root, turn: [82, 0, 0], torso: [0, 0, 4 * Math.sin(TAU * t * 2)], head: [-30, 0, 0], feet: [foot(1, 0), foot(-1, .5)], hands: [hand(1, .5), hand(-1, 0)] })] }
}

// Kneeling on soft ground: over to the side with the arms folded in, a roll across the shoulders, and up again.
function safeFall(t) {
  const over = between(t, .14, .4), roll = between(t, .4, .66), up = between(t, .68, .9), low = Math.min(over, 1 - up)
  // Down on the left side, across the back, up from the right side; then a cut back to the start.
  const turn = turned([0, 0, -82 * over], [-180 * roll, 0, 0], [0, 0, 82 * up])
  const root = [mix(-.55, .1, over) + .1 * roll + .25 * up, mix(.47, .19, low), .32 * Math.sin(Math.PI * roll) * -1]
  const tuck = { turn: [mix(-4, -62, low), 0, 0], knee: mix(86, 108, low), ankle: 38 }
  const fold = mix(.4, 1, Math.max(low, between(t, .02, .14)))
  return {
    camera: [[2.2, 1.7, 3.7], [.1, .42, 0], 33],
    players: [body({ root, turn, torso: [mix(4, 26, low), 0, 0], head: [mix(0, 26, low), 0, 0], feet: [{ ...tuck, turn: [tuck.turn[0], 0, 5] }, { ...tuck, turn: [tuck.turn[0], 0, -5] }], arms: arms([-58 * fold, -18 * fold, -12 * fold + 14 * (1 - fold)], [-58 * fold, 18 * fold, 12 * fold - 14 * (1 - fold)], -112 * fold - 10) })],
  }
}

export const A = {
  'a1-react-jog': { seconds: 4.4, still: .2, at: reactJog },
  'a2-skater-hops': { seconds: 3.2, still: .1, at: skaterHops },
  'a3-single-leg-ball': { seconds: 5, still: .16, at: ballRound },
  'a4-pushup-ball': { seconds: 3, still: .1, at: ballPlank },
  'a5-single-leg-hops': { seconds: 3.8, still: .14, at: legHops },
  'a6-spider-crawl': { seconds: 2.4, still: .1, at: spiderCrawl },
  'a7-falling': { seconds: 3.4, still: .3, cut: true, at: safeFall },
}
