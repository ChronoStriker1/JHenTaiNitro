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

export function findNextMissingThumbIndex(
  thumbByIndex: ReadonlyMap<number, GalleryPageThumb>,
  totalPages: number,
  pageIndex: number,
  isWebtoonMode: boolean,
  webtoonCount: number,
  failedIndices: Readonly<Record<number, boolean>>,
): number | undefined {
  if (
    pageIndex >= 0 &&
    pageIndex < totalPages &&
    !thumbByIndex.has(pageIndex) &&
    !failedIndices[pageIndex]
  ) {
    return pageIndex
  }
  if (isWebtoonMode) {
    const end = Math.min(totalPages, webtoonCount)
    for (let i = 0; i < end; i += 1) {
      if (!thumbByIndex.has(i) && !failedIndices[i]) {
        return i
      }
    }
  }
  return undefined
}

export function computeNextZoomScale(prev: number, factor: number): number {
  const raw = Math.max(1, Math.min(3.5, Math.round(prev * factor * 100) / 100))
  if (factor < 1 && raw < 1.06) return 1
  return raw
}

export function getWebtoonPageOffsetY(pageIndex: number, itemHeight: number, gap: number): number {
  return Math.max(0, pageIndex) * Math.max(1, itemHeight + gap)
}

export function getWebtoonPageIndexForOffsetY(
  offsetY: number,
  itemHeight: number,
  gap: number,
  visibleCount: number,
): number {
  if (visibleCount <= 0) return 0
  const stride = Math.max(1, itemHeight + gap)
  const idx = Math.floor((Math.max(0, offsetY) + itemHeight * 0.35) / stride)
  return Math.max(0, Math.min(visibleCount - 1, idx))
}
