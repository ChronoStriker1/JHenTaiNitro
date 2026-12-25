import { ImageLoader, type Image as NativeImage } from 'nitro-ui-renderer/hybrids'
import { getAllowedCustomOrigin, getCookieHeaderForUrl } from './cookiePolicy'
import { fetchScopedHttp, nativeOfflineFiles } from './duo'
import type { GalleryPageThumb } from './ehApi'

const loaderCache = new Map<string, ImageLoader>()
const spriteImagePromises = new Map<string, Promise<NativeImage>>()
const MAX_SPRITE_STRIP_CACHE = 40
let activeCookieHeader = ''
let maxImageRetries = 2

export function setImageCookieHeader(cookie: string) {
  if (activeCookieHeader !== cookie) {
    activeCookieHeader = cookie
  }
}

export function setMaxImageRetries(retries: number) {
  maxImageRetries = Math.max(0, Math.min(5, Math.round(retries)))
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '')
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const lookup = new Uint8Array(256)
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i
  let padding = 0
  if (clean.endsWith('==')) padding = 2
  else if (clean.endsWith('=')) padding = 1
  const outLen = Math.floor((clean.length * 3) / 4) - padding
  const bytes = new Uint8Array(outLen)
  let p = 0
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup[clean.charCodeAt(i)]
    const b = lookup[clean.charCodeAt(i + 1)]
    const c = lookup[clean.charCodeAt(i + 2)]
    const d = lookup[clean.charCodeAt(i + 3)]
    const triple = (a << 18) | (b << 12) | (c << 6) | d
    if (p < outLen) bytes[p++] = (triple >> 16) & 0xff
    if (p < outLen) bytes[p++] = (triple >> 8) & 0xff
    if (p < outLen) bytes[p++] = triple & 0xff
  }
  return bytes.buffer
}

export function clearImageLoaderCache() {
  loaderCache.clear()
  spriteImagePromises.clear()
}

export function getThumbImageLoader(thumb: GalleryPageThumb): ImageLoader | undefined {
  if (!thumb.thumbUrl) return undefined
  if (thumb.spriteWidth == null || thumb.spriteHeight == null || thumb.spriteOffsetX == null) {
    return getRemoteImageLoader(thumb.thumbUrl)
  }

  const cacheKey = `sprite:${thumb.thumbUrl}:${thumb.spriteOffsetX}:${thumb.spriteWidth}x${thumb.spriteHeight}`
  const existing = loaderCache.get(cacheKey)
  if (existing) return existing

  const startX = thumb.spriteOffsetX
  const width = thumb.spriteWidth
  const height = thumb.spriteHeight

  const loader = new ImageLoader(
    async () => {
      let stripPromise = spriteImagePromises.get(thumb.thumbUrl)
      if (!stripPromise) {
        const created = getRemoteImageLoader(thumb.thumbUrl)
          .loadImage()
          .catch((err) => {
            if (spriteImagePromises.get(thumb.thumbUrl) === created) {
              spriteImagePromises.delete(thumb.thumbUrl)
            }
            throw err
          })
        if (spriteImagePromises.size >= MAX_SPRITE_STRIP_CACHE) {
          const firstKey = spriteImagePromises.keys().next().value
          if (firstKey) spriteImagePromises.delete(firstKey)
        }
        spriteImagePromises.set(thumb.thumbUrl, created)
        stripPromise = created
      }
      const strip = await stripPromise
      const clampedStart = Math.max(0, Math.min(startX, Math.max(0, strip.width - 1)))
      const clampedEndX = Math.min(strip.width, clampedStart + width)
      const clampedEndY = Math.min(strip.height, height)
      if (clampedEndX <= clampedStart || clampedEndY <= 0) {
        return strip
      }
      return strip.cropAsync(clampedStart, 0, clampedEndX, clampedEndY)
    },
    { allowCaching: true, decodeOnLoad: true },
  )

  if (loaderCache.size > 500) {
    const firstKey = loaderCache.keys().next().value
    if (firstKey) loaderCache.delete(firstKey)
  }
  loaderCache.set(cacheKey, loader)
  return loader
}

export function getRemoteImageLoader(url: string): ImageLoader {
  const existing = loaderCache.get(url)
  if (existing) return existing

  const loader = new ImageLoader(
    async () => {
      if (url.startsWith('local://')) {
        const rel = url.slice('local://'.length)
        const b64 = await nativeOfflineFiles.readBase64(rel)
        if (!b64) {
          throw new Error(`Offline file missing: ${rel}`)
        }
        return base64ToArrayBuffer(b64)
      }

      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      }
      const allowedOrigin = getAllowedCustomOrigin()
      const cookieForUrl = getCookieHeaderForUrl(url, activeCookieHeader, allowedOrigin)
      let lastErr: unknown
      for (let attempt = 0; attempt <= maxImageRetries; attempt++) {
        try {
          if (cookieForUrl) {
            const res = await fetchScopedHttp({
              url,
              cookieHeader: cookieForUrl,
              allowedOrigin,
            })
            if (res.status < 200 || res.status >= 300) {
              throw new Error(`HTTP ${res.status} for ${url}`)
            }
            return res.body
          }
          const res = await fetch(url, { headers })
          if (!res.ok) {
            throw new Error(`HTTP ${res.status} for ${url}`)
          }
          return await res.arrayBuffer()
        } catch (err) {
          lastErr = err
          if (attempt < maxImageRetries) {
            await new Promise<void>((resolve) => setTimeout(() => resolve(), 350 * (attempt + 1)))
          }
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error(String(lastErr))
    },
    { allowCaching: true, decodeOnLoad: true },
  )

  // Bound cache size to avoid unbounded memory growth across long browsing sessions
  if (loaderCache.size > 400) {
    const firstKey = loaderCache.keys().next().value
    if (firstKey) loaderCache.delete(firstKey)
  }
  loaderCache.set(url, loader)
  return loader
}
