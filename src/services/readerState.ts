import type { GalleryDetail, GalleryPageThumb } from './ehApi'

export function computeThumbsPerPage(
  thumbnails: readonly GalleryPageThumb[],
  loadedThumbPages: number,
): number {
  if (thumbnails.length > 0 && loadedThumbPages > 0) {
    return Math.max(1, Math.round(thumbnails.length / loadedThumbPages))
  }
  return 20
}

export function getTargetThumbPage(pageIndex: number, thumbsPerPage: number): number {
  return Math.floor(Math.max(0, pageIndex) / Math.max(1, thumbsPerPage))
}

export function inferBatchSizeFromResponse(
  incoming: readonly GalleryPageThumb[],
  targetThumbPage: number,
  currentPerPage: number,
): number {
  if (targetThumbPage > 0 && incoming.length > 0) {
    let minIndex = incoming[0].index
    for (let i = 1; i < incoming.length; i += 1) {
      if (incoming[i].index < minIndex) minIndex = incoming[i].index
    }
    if (minIndex > 0 && minIndex % targetThumbPage === 0) {
      return minIndex / targetThumbPage
    }
  }
  return currentPerPage
}

export function mergeGalleryThumbnails(
  prev: GalleryDetail,
  incoming: readonly GalleryPageThumb[],
): GalleryDetail {
  const seen = new Set(prev.thumbnails.map((t) => t.index))
  const added = incoming.filter((t) => !seen.has(t.index))
  if (added.length === 0) {
    return prev
  }
  const merged = [...prev.thumbnails, ...added].sort((a, b) => a.index - b.index)
  return {
    ...prev,
    thumbnails: merged,
    loadedThumbPages: prev.loadedThumbPages + 1,
  }
}

export function shouldResolvePageIndex(
  idx: number,
  totalPages: number,
  resolvedUrls: Readonly<Record<number, string>>,
  failedIndices: Readonly<Record<number, boolean>>,
  inFlight: ReadonlySet<number>,
): boolean {
  if (idx < 0 || idx >= totalPages) return false
  if (resolvedUrls[idx] || failedIndices[idx] || inFlight.has(idx)) return false
  return true
}
