// How each drill moves (render.mjs draws it, player.js is the scene). A drill is one loop: at(t) is the whole picture for
// t from 0 to 1. `seconds` is one loop; `still` is the moment the loop starts from, which the still picture shows; `cut`
// marks a loop that starts over instead of coming round.
import { A } from './motions-a.mjs'
import { B } from './motions-b.mjs'
import { C } from './motions-c.mjs'
import { D } from './motions-d.mjs'

export const MOTIONS = { ...A, ...B, ...C, ...D }
