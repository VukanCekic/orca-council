import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { providers, validModel } from './lineup.mjs'
import { engineModels, resolveEngine } from '../runner/engines.mjs'

const run = promisify(execFile)
const options = { timeout: 9000, maxBuffer: 1024 * 1024, windowsHide: true }
async function list(provider) {
  // agy uses different CLI IDs for each effort, unlike Orca's grouped catalog.
  if (provider === 'agy') {
    const { exe, prefix } = resolveEngine('agy')
    const { stdout } = await run(exe, [...prefix, 'models'], options)
    return stdout.split(/\r?\n/).filter(line => line.includes('\t')).map(line => {
      const [id, label] = line.split('\t')
      return { id, label }
    })
  }
  const orca = process.env.ORCA_CLI_COMMAND || (process.platform === 'linux' ? 'orca-ide' : 'orca')
  const { stdout } = await run(orca,
    ['agent', 'models', '--environment', 'local', '--agent', provider, '--json'], options)
  return JSON.parse(stdout).result.models
}

export async function loadCatalog(query = list) {
  const defaults = engineModels()
  const models = {}, unavailable = []
  await Promise.all(providers.map(async provider => {
    const entries = new Map()
    try {
      for (const { id, label } of await query(provider)) {
        if (validModel(id)) entries.set(id, String(label || id).slice(0, 120))
      }
    } catch { /* Retain manual ID entry when a provider cannot list its models. */ }
    if (!entries.size) unavailable.push(provider)
    const id = defaults[provider]
    if (!entries.has(id)) entries.set(id, id)
    models[provider] = Array.from(entries, ([id, label]) => ({ id, label }))
  }))
  return { models, defaults, unavailable }
}
