import { build } from 'esbuild'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const outdir = await mkdtemp(join(tmpdir(), 'echo-tests-'))
try {
  const entries = (await readdir('tests')).filter(name => name.endsWith('.test.ts'))
  if (!entries.length) throw new Error('No tests found')
  await build({
    entryPoints: entries.map(name => join('tests', name)),
    outdir, platform: 'node', format: 'esm', bundle: true,
    outExtension: { '.js': '.mjs' }
  })
  const tests = entries.map(name => join(outdir, name.replace(/\.ts$/, '.mjs')))
  const result = spawnSync(process.execPath, ['--test', ...tests], { stdio: 'inherit' })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} finally {
  await rm(outdir, { recursive: true, force: true })
}
