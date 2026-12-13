// Keep the CLI and SDK on this machine, even if the shell has cloud keys.
import { getCLI } from './cli.mjs'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const host = '127.0.0.1'
const port = Number(process.env.PORT || 4130)
const dev = Number(process.env.DUCKWORKS_DEV_PORT || 8298)
const base = 'http://' + host + ':' + dev
for (const p of [port, dev, dev + 1])
  await new Promise((yes, no) => {
    const server = createServer()
    server.once('error', () => no(Error('Port ' + p + ' busy. Change PORT or DUCKWORKS_DEV_PORT.')))
    server.listen(p, host, () => server.close(yes))
  })
mkdirSync('.local', { recursive: true })
const cli = await getCLI()
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(INNGEST_|CLOUDFLARE_|CF_)/.test(k)),
)
Object.assign(env, {
  XDG_CONFIG_HOME: resolve('.local/config'),
  WRANGLER_LOG_PATH: resolve('.local/logs'),
  WRANGLER_REGISTRY_PATH: resolve('.local/registry'),
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_HIDE_BANNER: 'true',
  CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false',
  CI: 'true',
  INNGEST_NO_TELEMETRY: '1',
  DO_NOT_TRACK: '1',
})
const children = []
let exiting = false
function stop(code) {
  if (exiting) return
  exiting = true
  for (const p of children) if (p.exitCode === null) p.kill('SIGTERM')
  process.exitCode = code
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stop(0))
function launch(cmd, args, options) {
  const p = spawn(cmd, args, { stdio: 'inherit', ...options })
  children.push(p)
  p.once('error', (e) => {
    console.error(e.message)
    stop(1)
  })
  p.once('exit', (code) => stop(code ?? 1))
}
const wrangler = resolve('node_modules/wrangler/bin/wrangler.js')
execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local'], {
  env,
  stdio: 'inherit',
})
launch(
  process.execPath,
  [
    wrangler,
    'dev',
    '--local',
    '--ip',
    host,
    '--port',
    String(port),
    '--var',
    'DUCKWORKS_DEV_URL:' + base,
    '--test-scheduled',
    '--no-show-interactive-dev-session',
    '--log-level',
    'warn',
  ],
  { env },
)
console.log('Duckworks · http://' + host + ':' + port)
launch(
  cli,
  [
    '--log-level',
    'warn',
    'dev',
    '--host',
    host,
    '-p',
    String(dev),
    '--no-discovery',
    '--persist',
    '--tick',
    '75',
    '--retry-interval',
    '2',
    '--connect-gateway-port',
    String(dev + 1),
    '-u',
    'http://' + host + ':' + port + '/api/inngest',
  ],
  { env: { ...env, HOME: resolve('.local') }, cwd: resolve('.local') },
)
console.log('Inngest · ' + base)
