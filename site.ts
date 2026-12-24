export const home = 'https://monochrome-chess.vercel.app'

export function isSite(origin: string) {
  return /^(?:https:\/\/[a-z0-9._-]+|https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]))(?::\d+)?$/i.test(origin)
}

// A static script cannot infer its download host. Pass the origin on custom domains.
export function installCommand(origin: string) {
  if (!isSite(origin)) return
  const site = origin.includes('[') ? "'" + origin + "'" : origin
  return 'curl -fsSL ' + site + '/install.sh | sh' + (origin === home ? '' : ' -s -- ' + site)
}
