// Runs the browser flows one after another (npm run test:e2e; on every pull request, .github/workflows/browser.yml).
// They are found by name, scripts/e2e/*-flow.mjs, so a new one cannot be left out, and all of them run even when one
// fails. Each gets a fresh `next start`: the app's rate limits and caches live in that process. It serves .next-e2e,
// the build made for the mock (npm run build:e2e), never the ordinary build, which knows a real database.
//   npm run test:e2e                      every flow
//   npm run test:e2e -- coach signup      only these
import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, rmSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const PORT = 3100
const BASE = `http://localhost:${PORT}`
// Whatever .env.local holds on this computer: no shared rate limiter and no real email.
const OFFLINE = { UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '', RESEND_API_KEY: '' }
const root = fileURLToPath(new URL('../../', import.meta.url))
const flows = readdirSync(`${root}scripts/e2e`).filter(file => file.endsWith('-flow.mjs')).map(file => file.replace('-flow.mjs', ''))
const asked = process.argv.slice(2)
const answers = () => fetch(`${BASE}/login`).then(() => true, () => false)
const stop = why => { console.error(why); process.exit(2) }

if (!flows.length) stop('No scripts/e2e/*-flow.mjs to run.')
const unknown = asked.filter(name => !flows.includes(name))
if (unknown.length) stop(`No flow called ${unknown.join(', ')}. There are: ${flows.join(', ')}`)
if (!existsSync(`${root}.next-e2e/BUILD_ID`)) stop('Build the app for the mock first: npm run build:e2e')
if (await answers()) stop(`Something already answers on port ${PORT}. Stop it first: a flow must meet this build.`)

const node = (args, env, stdio) => spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env }, stdio })
const exit = child => new Promise(resolve => { child.once('exit', code => resolve(code ?? 1)) })

/** One flow against its own server: whether it passed. Its screenshots and the server's log go to .e2e-out/<flow>/. */
async function runFlow(name) {
  const out = `${root}.e2e-out/${name}/`
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const log = openSync(`${out}server.log`, 'w')
  const server = node(['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { ...OFFLINE, NEXT_DIST_DIR: '.next-e2e' }, ['ignore', log, log])
  closeSync(log)
  const stopped = exit(server)
  try {
    for (const until = Date.now() + 30_000; !(await answers()); await wait(250)) {
      if (server.exitCode !== null || Date.now() > until) { console.log(`FAIL the app did not start, see ${out}server.log`); return false }
    }
    return await exit(node([`scripts/e2e/${name}-flow.mjs`], { E2E_BASE_URL: BASE, E2E_OUT: out }, 'inherit')) === 0
  } finally {
    server.kill()
    await stopped
  }
}

// A flow walks one day: started just before midnight in Bangkok, its "today" would be yesterday half-way. Two minutes at most.
const pastMidnight = async () => {
  const left = 864e5 - (Date.now() + 7 * 36e5) % 864e5
  if (left > 120e3) return
  console.log(`waiting ${Math.ceil(left / 1000)} s for midnight in Bangkok to pass`)
  await wait(left + 1000)
}

const results = []
for (const name of asked.length ? asked : flows) {
  console.log(`\n=== ${name} ===`)
  await pastMidnight()
  const startedAt = Date.now()
  results.push({ name, ok: await runFlow(name), seconds: Math.round((Date.now() - startedAt) / 1000) })
}
console.log(`\n${results.map(({ name, ok, seconds }) => `${ok ? 'PASS' : 'FAIL'} ${name} (${seconds} s)`).join('\n')}`)
process.exit(results.every(result => result.ok) ? 0 : 1)
