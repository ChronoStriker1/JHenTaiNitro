import { ImageLoader, type Image as NativeImage } from 'nitro-ui-renderer/hybrids'
import type { GalleryPageThumb } from './ehApi'

const loaderCache = new Map<string, ImageLoader>()
const spriteImagePromises = new Map<string, Promise<NativeImage>>()
let activeCookieHeader = ''

export function setImageCookieHeader(cookie: string) {
  if (activeCookieHeader !== cookie) {
    activeCookieHeader = cookie
  }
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
        stripPromise = getRemoteImageLoader(thumb.thumbUrl).loadImage()
        spriteImagePromises.set(thumb.thumbUrl, stripPromise)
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
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      }
      if (activeCookieHeader) {
        headers['Cookie'] = activeCookieHeader
      }
      const res = await fetch(url, { headers })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`)
      }
      return res.arrayBuffer()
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
