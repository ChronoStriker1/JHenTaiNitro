import { describe, expect, test } from 'bun:test'
import type { GalleryDetail, GalleryPageThumb } from '../src/services/ehApi'
import {
  computeThumbsPerPage,
  getTargetThumbPage,
  inferBatchSizeFromResponse,
  mergeGalleryThumbnails,
  shouldResolvePageIndex,
} from '../src/services/readerState'

function makeBatch(start: number, count: number): GalleryPageThumb[] {
  return Array.from({ length: count }, (_, offset) => {
    const index = start + offset
    return {
      index,
      pageUrl: `https://e-hentai.org/s/abcdef1234/100-${index + 1}`,
      thumbUrl: `https://ehgt.org/t/ab/cd/${index + 1}.jpg`,
    }
  })
}

function makeDetail(pageCount: number, thumbnails: GalleryPageThumb[], loadedThumbPages = 1): GalleryDetail {
  return {
    gid: 100,
    token: 'abcdef1234',
    url: 'https://e-hentai.org/g/100/abcdef1234/',
    title: 'Sample Gallery',
    category: 'Manga',
    coverUrl: 'https://ehgt.org/t/ab/cd/cover.jpg',
    uploader: 'tester',
    publishTime: '2026-01-01 00:00',
    pageCount,
    rating: 4.5,
    fileSize: '50 MB',
    favoritedCount: '10',
    tags: [],
    tagsByNamespace: {},
    comments: [],
    thumbnails,
    loadedThumbPages,
  }
}

describe('reader thumbnail paging past the second batch', () => {
  test('loads pages 21, 41, 61, and 81 in a 100-page gallery with 20 thumbnails per batch', () => {
    let detail = makeDetail(100, makeBatch(0, 20), 1)
    const perPage = computeThumbsPerPage(detail.thumbnails, detail.loadedThumbPages)
    expect(perPage).toBe(20)

    const batchForPage21 = getTargetThumbPage(20, perPage)
    expect(batchForPage21).toBe(1)
    detail = mergeGalleryThumbnails(detail, makeBatch(20, 20))
    expect(detail.thumbnails.length).toBe(40)
    expect(detail.loadedThumbPages).toBe(2)

    const batchForPage41 = getTargetThumbPage(40, perPage)
    expect(batchForPage41).toBe(2)
    expect(computeThumbsPerPage(detail.thumbnails, detail.loadedThumbPages)).toBe(20)
    detail = mergeGalleryThumbnails(detail, makeBatch(40, 20))
    expect(detail.thumbnails.length).toBe(60)
    expect(detail.loadedThumbPages).toBe(3)
    expect(detail.thumbnails.some((t) => t.index === 40)).toBe(true)

    const batchForPage61 = getTargetThumbPage(60, perPage)
    expect(batchForPage61).toBe(3)
    detail = mergeGalleryThumbnails(detail, makeBatch(60, 20))
    expect(detail.thumbnails.length).toBe(80)
    expect(detail.loadedThumbPages).toBe(4)

    const batchForPage81 = getTargetThumbPage(80, perPage)
    expect(batchForPage81).toBe(4)
    detail = mergeGalleryThumbnails(detail, makeBatch(80, 20))
    expect(detail.thumbnails.length).toBe(100)
    expect(detail.loadedThumbPages).toBe(5)
  })

  test('skips state update when no new thumbnails arrive', () => {
    const initial = makeDetail(100, [...makeBatch(0, 20), ...makeBatch(20, 20)], 2)
    const afterDuplicate = mergeGalleryThumbnails(initial, makeBatch(20, 20))
    expect(afterDuplicate).toBe(initial)

    const afterEmpty = mergeGalleryThumbnails(initial, [])
    expect(afterEmpty).toBe(initial)
  })

  test('keeps initial batch size stable after merging a partial final batch', () => {
    let detail = makeDetail(90, makeBatch(0, 20), 1)
    const perPage = computeThumbsPerPage(detail.thumbnails, detail.loadedThumbPages)
    expect(perPage).toBe(20)

    expect(getTargetThumbPage(84, perPage)).toBe(4)
    detail = mergeGalleryThumbnails(detail, makeBatch(80, 10))
    expect(detail.thumbnails.length).toBe(30)
    expect(detail.loadedThumbPages).toBe(2)

    expect(getTargetThumbPage(40, perPage)).toBe(2)
  })

  test('infers real batch size from response index when initial fallback differs', () => {
    expect(inferBatchSizeFromResponse(makeBatch(20, 20), 1, 40)).toBe(20)
    expect(inferBatchSizeFromResponse(makeBatch(40, 20), 2, 20)).toBe(20)
    expect(inferBatchSizeFromResponse([], 1, 20)).toBe(20)
  })
})

describe('reader failed page resolution guard', () => {
  test('blocks retries for failed indices until cleared', () => {
    const resolved: Record<number, string> = {}
    const failed: Record<number, boolean> = {}
    const inFlight = new Set<number>()

    expect(shouldResolvePageIndex(0, 10, resolved, failed, inFlight)).toBe(true)

    inFlight.add(0)
    expect(shouldResolvePageIndex(0, 10, resolved, failed, inFlight)).toBe(false)

    inFlight.delete(0)
    failed[0] = true
    expect(shouldResolvePageIndex(0, 10, resolved, failed, inFlight)).toBe(false)

    delete failed[0]
    expect(shouldResolvePageIndex(0, 10, resolved, failed, inFlight)).toBe(true)

    resolved[0] = 'https://example.invalid/page1.jpg'
    expect(shouldResolvePageIndex(0, 10, resolved, failed, inFlight)).toBe(false)

    expect(shouldResolvePageIndex(-1, 10, resolved, failed, inFlight)).toBe(false)
    expect(shouldResolvePageIndex(10, 10, resolved, failed, inFlight)).toBe(false)
  })
})
