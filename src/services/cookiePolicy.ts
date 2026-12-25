const ALLOWED_COOKIE_DOMAINS = ['e-hentai.org', 'exhentai.org'] as const
let activeCustomOrigin = ''

export function setAllowedCustomOrigin(origin: string): void {
  activeCustomOrigin = origin.trim().replace(/\/+$/, '')
}

export function getAllowedCustomOrigin(): string {
  return activeCustomOrigin
}

function isAllowedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase()
  if (!host || host.startsWith('.') || host.endsWith('.') || host.includes('..')) {
    return false
  }
  return ALLOWED_COOKIE_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  )
}

export function canSendCookiesToUrl(
  rawUrl: string,
  customOrigin: string = activeCustomOrigin,
): boolean {
  if (!rawUrl) return false
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:') {
    return false
  }
  if (isAllowedHostname(parsed.hostname)) {
    return true
  }
  if (customOrigin) {
    try {
      const custom = new URL(customOrigin.trim())
      if (custom.protocol === 'https:' && parsed.origin === custom.origin) {
        return true
      }
    } catch {
      return false
    }
  }
  return false
}

export function getCookieHeaderForUrl(
  rawUrl: string,
  cookieHeader?: string,
  customOrigin: string = activeCustomOrigin,
): string {
  if (!cookieHeader) return ''
  return canSendCookiesToUrl(rawUrl, customOrigin) ? cookieHeader : ''
}
