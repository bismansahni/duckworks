import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  chmodSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'

// GitHub release asset digests for github.com/inngest/inngest/releases/tag/v1.53.0.
// Keep the dev-only binary out of the source distribution and production install.
const version = '1.53.0'
const checksums = {
  darwin_amd64: '06cdb4e98fe0e419ea2a8f1aa76d93ebe6090a138f580a1ab142d45a77285224',
  darwin_arm64: '41a8410a936680ebee520ec0a6cc4c98f8a8da9f2410feaba73d75c8b6c78871',
  linux_amd64: '9d65fd6968d077ac7350da6260bd7e866b01fe11a5b5493f86d0a28aa79ab0f8',
  linux_arm64: '71107537849881dc460d526f0850c6fdc63505f4df71006e9c063cbccf97f4b6',
  windows_amd64: 'dd8103f4d3719bfd58f12e3486366b41142e9e90cebb89cb4c8123a6ba5ddfb0',
  windows_arm64: '648adc744cb49d7d6772529756eaee0b0d64eb9cbed79f30e6c9357e7bb29fec',
}
export async function getCLI() {
  if (process.env.DUCKWORKS_CLI) return resolve(process.env.DUCKWORKS_CLI)
  const win = process.platform === 'win32'
  const name = win ? 'inngest.exe' : 'inngest'
  const platform =
    (win ? 'windows' : process.platform) + '_' + (process.arch === 'x64' ? 'amd64' : process.arch)
  if (!checksums[platform]) throw Error('Set DUCKWORKS_CLI to a compatible local Inngest executable.')
  const cache = resolve('.local', 'cli-' + version + '-' + platform)
  const dest = join(cache, name)
  if (existsSync(dest)) return dest
  mkdirSync(cache, { recursive: true })
  const tmp = mkdtempSync(join(cache, 'fetch-'))
  const archive = 'inngest_' + version + '_' + platform + (win ? '.zip' : '.tar.gz')
  const file = join(tmp, archive)
  console.log('Preparing the local Inngest Dev Server v' + version + ' (first run only)')
  try {
    const res = await fetch(
      'https://github.com/inngest/inngest/releases/download/v' + version + '/' + archive,
      { signal: AbortSignal.timeout(120000) },
    )
    if (!res.ok)
      throw Error(
        'Could not download ' +
          archive +
          ' · HTTP ' +
          res.status +
          '. Set DUCKWORKS_CLI for an existing install.',
      )
    const bytes = Buffer.from(await res.arrayBuffer())
    if (createHash('sha256').update(bytes).digest('hex') !== checksums[platform])
      throw Error('Unexpected Inngest release digest')
    writeFileSync(file, bytes)
    execFileSync('tar', ['-xf', file, '-C', tmp, name])
    chmodSync(join(tmp, name), 0o755)
    renameSync(join(tmp, name), dest)
    return dest
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
