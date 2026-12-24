// Fixed role IDs keep streams, output paths and anonymous labels independent of provider.
export const seats = ['reviewer1', 'reviewer2', 'reviewer3']
export const providers = ['claude', 'codex', 'agy']
export const validModel = id => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:/@+\[\]-]{0,159}$/.test(id)

export function validateLineup(input) {
  const result = {}
  for (const key of [...seats, 'chair']) {
    const role = input?.[key]
    if (!providers.includes(role?.provider)) throw new Error('Choose a provider for ' + key)
    if (!validModel(role.model)) throw new Error('Enter a valid model ID for ' + key)
    result[key] = { provider: role.provider, model: role.model }
  }
  return result
}
