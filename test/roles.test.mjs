import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import { ask, history, RUNNER } from '../lib/ask.mjs'
import { loadCatalog } from '../lib/catalog.mjs'
import { validateLineup } from '../lib/lineup.mjs'
import { readCouncilView, readCouncilAnswer } from '../lib/council-view.mjs'
import { chairSpec, memberSpec, WIN } from '../runner/engines.mjs'

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'council-roles-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
const lineup = {
  reviewer1: { provider: 'codex', model: 'model-alpha' },
  reviewer2: { provider: 'codex', model: 'model-beta' },
  reviewer3: { provider: 'codex', model: 'custom/model:high' },
  chair: { provider: 'agy', model: 'model-gamma' }
}
for (const provider of ['agy', 'codex', 'claude']) {
  test('same-provider seats, blind unsealing, history and ' + provider + ' chair', async (t) => {
    const dir = fixture(t)
    const config = { ...lineup, chair: { provider, model: 'judge-v1' } }
    const host = {
      async call(method, args) {
        if (method === 'workspace.list') return { workspaces: [{ id: 'w', path: dir, name: 'demo' }] }
        assert.equal(method, 'terminal.create')
        assert.ok(!args.command.includes('judge-v1'))
        const file = args.command.match(/--lineup "([^"]+)"/)[1]
        assert.deepEqual(JSON.parse(fs.readFileSync(file)), config)
        const result = spawnSync(
          process.execPath,
          [RUNNER, 'decision', 'Trial', '--lineup', file, '--project', dir, '--dry-run', '--no-open'],
          { encoding: 'utf8' }
        )
        assert.equal(result.status, 0, result.stderr)
        return { terminalId: 'demo' }
      }
    }
    await ask(host, { workspaceId: 'w', question: 'Trial', lineup: config, dryRun: true })
    const [item] = (await history(host, { workspaceId: 'w' })).items
    assert.deepEqual(item.lineup, config)
    const ref = { dir: path.join(dir, '.council', item.dir) }
    const view = readCouncilView(ref, dir)
    assert.equal(view.verdict.status, 'ok')
    assert.equal(view.chair.provider, provider)
    assert.equal(view.chair.model, 'judge-v1')
    assert.equal(item.favouredModel, config[view.verdict.mapping.A].model)
    assert.equal(new Set(view.members.map((m) => m.label)).size, 3)
    for (const m of view.members) {
      assert.equal(m.model, config[m.engine].model)
      assert.equal(m.provider, 'codex')
      assert.ok(readCouncilAnswer(ref, dir, m.engine).ok)
      assert.ok(fs.existsSync(path.join(ref.dir, 'raw', m.engine + '.last.md')))
    }
    const prompt = fs.readFileSync(path.join(ref.dir, 'raw', 'chair-input.md'), 'utf8')
    assert.doesNotMatch(prompt, /reviewer[123]|judge-v1|custom\/model|Codex|OpenAI/)
  })
}
test('each provider gets the exact requested model and isolated chair working directory', (t) => {
  const dir = fixture(t)
  for (const provider of ['claude', 'codex', 'agy']) {
    const exe = path.join(dir, WIN ? provider + '.exe' : provider)
    fs.writeFileSync(exe, '')
    if (WIN && provider === 'codex') fs.writeFileSync(path.join(dir, 'codex.cmd'), '"%dp0%\\codex.exe"')
    const opt = {
      env: { PATH: dir },
      engine: provider,
      provider,
      seat: 'reviewer1',
      projectDir: dir,
      logDir: dir,
      emptyDir: path.join(dir, 'empty'),
      prompt: 'example',
      timeoutSec: 60,
      models: { [provider]: 'foo/model:high' }
    }
    const chair = chairSpec(opt)
    assert.equal(chair.cwd, opt.emptyDir)
    assert.equal(chair.name, 'chair')
    for (const spec of [memberSpec(opt), chair]) {
      assert.equal(spec.exe, exe)
      assert.equal(spec.args[spec.args.indexOf(provider === 'codex' ? '-m' : '--model') + 1], 'foo/model:high')
    }
  }
})
test('malformed roles and option-like model IDs are rejected', () => {
  for (const chair of [
    null,
    { provider: 'other', model: 'ok' },
    { provider: 'agy', model: '--bad' },
    { provider: 'claude', model: 'a; b' }
  ]) {
    assert.throws(() => validateLineup({ ...lineup, chair }))
  }
})
test('Facts uses only the designated checker unless full is requested', (t) => {
  const dir = fixture(t)
  const file = path.join(dir, 'lineup.json')
  fs.writeFileSync(file, JSON.stringify({ ...lineup, reviewer2: { provider: 'agy', model: 'checker' } }))
  for (const full of [false, true]) {
    const run = spawnSync(
      process.execPath,
      [
        RUNNER,
        'facts',
        'check',
        '--lineup',
        file,
        '--project',
        dir,
        '--dry-run',
        '--no-open',
        ...(full ? ['--full'] : [])
      ],
      { encoding: 'utf8' }
    )
    assert.equal(run.status, 0, run.stderr)
    const lines = fs
      .readFileSync(path.join(dir, '.council', 'index.jsonl'), 'utf8')
      .trim()
      .split('\n')
    const { members } = JSON.parse(lines.at(-1))
    assert.equal(members.length, full ? 3 : 1)
    assert.equal(members.find((m) => m.engine === 'reviewer2').model, 'checker')
  }
})

test('unfinished and legacy runs return serializable history without a winner', async (t) => {
  const dir = fixture(t)
  const raw = path.join(dir, '.council', '2026-12-01-example', 'raw')
  fs.mkdirSync(raw, { recursive: true })
  fs.writeFileSync(path.join(raw, '..', 'brief.md'), '# Test')
  fs.writeFileSync(
    path.join(raw, 'status.json'),
    JSON.stringify({ kind: 'council', state: 'running', pid: process.pid, members: [] })
  )
  const host = { call: async () => ({ workspaces: [{ id: 'w', path: dir, name: 'trial' }] }) }
  const result = await history(host, { workspaceId: 'w' })
  assert.equal(result.items[0].favouredModel, null)
  assert.deepEqual(result, JSON.parse(JSON.stringify(result)))
})

test('configured Codex routes retain user provider settings only with MCP disabled', async (t) => {
  const { codexSettings } = await import('../runner/engines.mjs')
  const dir = fixture(t)
  const cli = { exe: process.execPath, prefix: [path.join(dir, 'check.cjs')] }
  fs.writeFileSync(
    cli.prefix[0],
    "console.log(JSON.stringify([{name:'demo',enabled:!process.argv.includes('mcp_servers.demo.enabled=false')}]))"
  )
  const settings = codexSettings(dir, cli)
  assert.ok(settings.includes('mcp_servers.demo.enabled=false'))
  assert.ok(settings.includes('hooks') && settings.includes('plugins'))
  assert.ok(!settings.includes('--ignore-user-config'))
  fs.writeFileSync(cli.prefix[0], "console.log(JSON.stringify([{name:'demo',enabled:true}]))")
  assert.throws(() => codexSettings(dir, cli), /Could not verify/)
})

test('model lists keep manual entry and defaults when a provider is offline', async () => {
  const catalog = await loadCatalog(async (provider) => {
    if (provider === 'agy') throw new Error('offline')
    return [{ id: 'example', label: 'First' }, { id: 'example', label: 'Updated' }, { id: '--invalid' }]
  })
  assert.deepEqual(catalog.unavailable, ['agy'])
  for (const key of ['agy', 'claude', 'codex']) {
    assert.ok(catalog.models[key].some((model) => model.id === catalog.defaults[key]))
  }
  assert.deepEqual(
    catalog.models.claude.filter((m) => m.id === 'example'),
    [{ id: 'example', label: 'Updated' }]
  )
  assert.ok(!catalog.models.codex.some((m) => m.id === '--invalid'))
})
