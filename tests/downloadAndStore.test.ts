import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { resetNativeMockHandlers, setNativeMockHandlers } from './helpers/mockNative'

const store = await import('../src/services/store')
const downloadManager = await import('../src/services/downloadManager')

function textToArrayBuffer(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}

const storage = new Map<string, string>()
const files = new Set<string>()
let downloadHandler: (url: string, relPath: string) => Promise<boolean> = async (_url, relPath) => {
  files.add(relPath)
  return true
}
let scopedHttpHandler: (url: string) => Promise<{ status: number; body: ArrayBuffer }> = async () => ({
  status: 200,
  body: textToArrayBuffer(`<html><body><img id="img" src="https://198-51-100-1.hath.network/h/p.jpg" />${' '.repeat(250)}</body></html>`),
})

function installMocks() {
  setNativeMockHandlers({
    getStorage: (key) => storage.get(key),
    setStorage: (key, value) => {
      storage.set(key, value)
    },
    removeStorage: (key) => {
      storage.delete(key)
    },
    localFileExists: (relPath) => files.has(relPath),
    downloadFile: (url, relPath) => downloadHandler(url, relPath),
    deleteLocalDirectory: (relPath) => {
      if (!relPath) {
        files.clear()
        return
      }
      const prefix = `${relPath}/`
      for (const f of Array.from(files)) {
        if (f === relPath || f.startsWith(prefix)) files.delete(f)
      }
    },
    getDownloadsSizeBytes: () => files.size * 1024,
    fetchScopedHttp: (url) => scopedHttpHandler(url),
  })
}

function makeSeedDetail(gid: number, pageCount: number, thumbCount = pageCount) {
  return {
    gid,
    token: 'abcdef1234',
    url: `https://e-hentai.org/g/${gid}/abcdef1234/`,
    title: `Gallery ${gid}`,
    category: 'Manga',
    coverUrl: `https://ehgt.org/t/${gid}/cover.jpg`,
    uploader: 'tester',
    publishTime: '2026-01-01 00:00',
    pageCount,
    rating: 4.5,
    fileSize: '10 MB',
    favoritedCount: '5',
    apiUid: 42,
    apiKey: 'secret-api-key-should-not-be-saved',
    tags: ['male:glasses', 'language:english'],
    tagsByNamespace: { male: ['glasses'], language: ['english'] },
    comments: [{ id: '1', author: 'a', time: '', score: '0', isUploader: false, text: 'hi' }],
    thumbnails: Array.from({ length: thumbCount }, (_, i) => ({
      index: i,
      pageUrl: `https://e-hentai.org/s/${(gid * 1000 + i).toString(16).padStart(10, '0')}/${gid}-${i + 1}`,
      thumbUrl: `https://ehgt.org/t/${gid}/${i + 1}.jpg`,
    })),
    loadedThumbPages: thumbCount > 0 ? 1 : 0,
  }
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for condition')
    }
    await new Promise((r) => setTimeout(r, 10))
  }
}

describe('store integrity (A6/B13/B15, A7/B17, A15/B25, A22, B23)', () => {
  beforeEach(() => {
    installMocks()
    storage.clear()
    files.clear()
    store.updateSettings({ ...store.DEFAULT_SETTINGS })
  })

  afterEach(resetNativeMockHandlers)

  test('resetPreferences keeps appLockEnabled, privacyBlurEnabled, and customDomain (A7, B17)', () => {
    store.updateSettings({
      appLockEnabled: true,
      privacyBlurEnabled: true,
      customDomain: 'https://mirror.example.com:8443',
      readingOrder: 'ltr',
      themeMode: 'dark',
    })

    store.resetPreferences()
    const s = store.getStoreState().settings
    expect(s.appLockEnabled).toBe(true)
    expect(s.privacyBlurEnabled).toBe(true)
    expect(s.customDomain).toBe('https://mirror.example.com:8443')
    expect(s.readingOrder).toBe('rtl')
    expect(s.themeMode).toBe('system')
  })

  test('invertTapZones stays in sync with tapZonePreset and migrates legacy settings (A6, B13, B15)', () => {
    store.updateSettings({ tapZonePreset: 'standard', invertTapZones: false })
    store.updateSettings({ invertTapZones: true })
    expect(store.getStoreState().settings.tapZonePreset).toBe('inverted')
    expect(store.getStoreState().settings.invertTapZones).toBe(true)

    store.updateSettings({ invertTapZones: false })
    expect(store.getStoreState().settings.tapZonePreset).toBe('standard')
    expect(store.getStoreState().settings.invertTapZones).toBe(false)

    const migratedV02 = store.mergeLoadedSettings({ invertTapZones: true })
    expect(migratedV02.tapZonePreset).toBe('inverted')
    expect(migratedV02.invertTapZones).toBe(true)

    const migratedV03 = store.mergeLoadedSettings({
      tapZonePreset: 'standard',
      invertTapZones: true,
    })
    expect(migratedV03.tapZonePreset).toBe('inverted')
    expect(migratedV03.invertTapZones).toBe(true)

    const explicitNonStandard = store.mergeLoadedSettings({
      tapZonePreset: 'leftHanded',
      invertTapZones: true,
    })
    expect(explicitNonStandard.tapZonePreset).toBe('leftHanded')
    expect(explicitNonStandard.invertTapZones).toBe(false)
  })

  test('toggleBookmark stores only GallerySummary fields without apiKey or comments (A22)', () => {
    const detail = makeSeedDetail(5001, 10, 10)
    if (store.isBookmarked(detail.gid)) {
      store.toggleBookmark(detail)
    }
    store.toggleBookmark(detail)
    const saved = store.getStoreState().bookmarks.find((b) => b.gid === detail.gid) as any
    expect(saved).toBeDefined()
    expect(saved.gid).toBe(5001)
    expect(saved.title).toBe('Gallery 5001')
    expect(saved.apiKey).toBeUndefined()
    expect(saved.apiUid).toBeUndefined()
    expect(saved.thumbnails).toBeUndefined()
    expect(saved.comments).toBeUndefined()
    store.toggleBookmark(detail)
  })

  test('tag block rule male:glasses does not block female:glasses while prefix rules still match (B23)', () => {
    const rule = { id: 'r1', target: 'tag' as const, pattern: 'male:glasses', isRegex: false, enabled: true }
    const maleGallery = { ...makeSeedDetail(6001, 5, 0), tags: ['male:glasses', 'language:english'] }
    const femaleGallery = { ...makeSeedDetail(6002, 5, 0), tags: ['female:glasses', 'language:english'] }

    expect(store.isGalleryBlocked(maleGallery, [rule])).toBe(true)
    expect(store.isGalleryBlocked(femaleGallery, [rule])).toBe(false)

    const partialNamespaced = { id: 'r4', target: 'tag' as const, pattern: 'female:glass', isRegex: false, enabled: true }
    expect(store.isGalleryBlocked(femaleGallery, [partialNamespaced])).toBe(true)
    expect(store.isGalleryBlocked(maleGallery, [partialNamespaced])).toBe(false)

    const unnamespaced = { id: 'r2', target: 'tag' as const, pattern: 'glasses', isRegex: false, enabled: true }
    expect(store.isGalleryBlocked(femaleGallery, [unnamespaced])).toBe(true)

    const nsPrefix = { id: 'r3', target: 'tag' as const, pattern: 'male:', isRegex: false, enabled: true }
    expect(store.isGalleryBlocked(maleGallery, [nsPrefix])).toBe(true)
    expect(store.isGalleryBlocked(femaleGallery, [nsPrefix])).toBe(false)
  })

  test('offlineRecordToDetail does not invent ?p=idx URLs or cover placeholders for missing pages (A15, B25)', () => {
    const record: any = {
      gid: 7001,
      token: 'abcdef1234',
      url: 'https://e-hentai.org/g/7001/abcdef1234/',
      title: 'Partial Offline',
      category: 'Manga',
      uploader: 'u',
      publishTime: '2026-01-01',
      rating: 4,
      pageCount: 3,
      fileSize: '5 MB',
      coverUrl: 'https://ehgt.org/t/cover.jpg',
      group: 'Default',
      status: 'paused',
      downloadedPages: 1,
      addedAt: Date.now(),
      pagePaths: { 0: '7001/p0001.jpg' },
      pageUrls: { 0: 'https://e-hentai.org/s/aaaa/7001-1', 1: 'https://e-hentai.org/s/bbbb/7001-2' },
      tags: [],
      tagsByNamespace: {},
    }
    const detail = store.offlineRecordToDetail(record)
    expect(detail.thumbnails[0].thumbUrl).toBe('local://7001/p0001.jpg')
    expect(detail.thumbnails[1].pageUrl).toBe('https://e-hentai.org/s/bbbb/7001-2')
    expect(detail.thumbnails[1].thumbUrl).toBe('')
    expect(detail.thumbnails[2].pageUrl).toBe('')
    expect(detail.thumbnails[2].thumbUrl).toBe('')
  })
})

describe('downloadManager reliability (A1/B20, A3/B19, A4/B16/B24, A14/B21, B32)', () => {
  beforeEach(() => {
    installMocks()
    storage.clear()
    files.clear()
    store.updateSettings({ ...store.DEFAULT_SETTINGS, downloadOriginalByDefault: false })
    store.clearAllOfflineGalleries()
    downloadHandler = async (_url, relPath) => {
      files.add(relPath)
      return true
    }
    scopedHttpHandler = async () => ({
      status: 200,
      body: textToArrayBuffer(`<html><body><img id="img" src="https://198-51-100-1.hath.network/h/p.jpg" />${' '.repeat(250)}</body></html>`),
    })
  })

  afterEach(() => {
    store.clearAllOfflineGalleries()
    resetNativeMockHandlers()
  })

  test('pause then immediate resume keeps new controller authoritative and completable (A1, B20)', async () => {
    let releaseFirstPage!: () => void
    const firstPageGate = new Promise<void>((r) => {
      releaseFirstPage = r
    })
    let releaseSecondPage!: () => void
    const secondPageGate = new Promise<void>((r) => {
      releaseSecondPage = r
    })
    let firstDownloadStarted = false
    let secondPageStarted = false

    scopedHttpHandler = async (url) => {
      if (url.includes('/g/8001/')) {
        const anchors = [0, 1, 2].map(
          (i) =>
            `<a href="https://e-hentai.org/s/${(8001 * 1000 + i).toString(16).padStart(10, '0')}/8001-${i + 1}"><img src="https://ehgt.org/t/8001/${i + 1}.jpg" /></a>`,
        )
        return {
          status: 200,
          body: textToArrayBuffer(
            `<html><h1 id="gn">G8001</h1><tr><td>Length:</td><td class="gdt2">3 pages</td></tr><div id="gdt">${anchors.join('')}</div><div id="cdiv"></div>${' '.repeat(250)}</html>`,
          ),
        }
      }
      return {
        status: 200,
        body: textToArrayBuffer(`<html><body><img id="img" src="https://198-51-100-1.hath.network/h/p.jpg" />${' '.repeat(250)}</body></html>`),
      }
    }

    downloadHandler = async (_url, relPath) => {
      if (relPath === '8001/p0001.jpg' && !firstDownloadStarted) {
        firstDownloadStarted = true
        await firstPageGate
      }
      if (relPath === '8001/p0002.jpg' && !secondPageStarted) {
        secondPageStarted = true
        await secondPageGate
      }
      files.add(relPath)
      return true
    }

    const detail = makeSeedDetail(8001, 3, 3)
    downloadManager.startOfflineDownload(detail)
    await waitFor(() => firstDownloadStarted)

    downloadManager.pauseOfflineDownload(8001)
    downloadManager.resumeOfflineDownload(8001)

    releaseFirstPage()
    await waitFor(() => secondPageStarted)
    expect(store.getOfflineGallery(8001)?.status).toBe('downloading')

    downloadManager.pauseOfflineDownload(8001)
    releaseSecondPage()
    await waitFor(() => store.getOfflineGallery(8001)?.status === 'paused')
    await new Promise((r) => setTimeout(r, 40))
    expect(files.has('8001/p0003.jpg')).toBe(false)

    downloadManager.resumeOfflineDownload(8001)
    await waitFor(() => store.getOfflineGallery(8001)?.status === 'completed')

    const rec = store.getOfflineGallery(8001)
    expect(rec?.status).toBe('completed')
    expect(rec?.downloadedPages).toBe(3)
  })

  test('downloads galleries with more than 40 thumbnail batches (A3, B19)', async () => {
    const totalPages = 84
    const batchSize = 2
    scopedHttpHandler = async (url) => {
      const pMatch = url.match(/[?&]p=(\d+)/)
      if (url.includes('/g/8002/')) {
        const batch = pMatch ? parseInt(pMatch[1], 10) : 0
        const startIdx = batch * batchSize
        if (startIdx >= totalPages) {
          return { status: 200, body: textToArrayBuffer(`<html><h1 id="gn">Big</h1><div id="gdt"></div><div id="cdiv"></div>${' '.repeat(250)}</html>`) }
        }
        const anchors: string[] = []
        for (let i = startIdx; i < Math.min(totalPages, startIdx + batchSize); i++) {
          anchors.push(`<a href="https://e-hentai.org/s/${(0xabcdef00 + i).toString(16)}/8002-${i + 1}"><img src="https://ehgt.org/t/${i}.jpg" /></a>`)
        }
        return {
          status: 200,
          body: textToArrayBuffer(
            `<html><h1 id="gn">Big</h1><tr><td>Length:</td><td class="gdt2">${totalPages} pages</td></tr><div id="gdt">${anchors.join('')}</div><div id="cdiv"></div>${' '.repeat(250)}</html>`,
          ),
        }
      }
      return {
        status: 200,
        body: textToArrayBuffer(`<html><body><img id="img" src="https://198-51-100-2.hath.network/h/p.jpg" />${' '.repeat(250)}</body></html>`),
      }
    }

    const seed = makeSeedDetail(8002, totalPages, 0)
    downloadManager.startOfflineDownload(seed)
    await waitFor(() => {
      const st = store.getOfflineGallery(8002)?.status
      return st === 'completed' || st === 'error'
    }, 5000)

    const rec = store.getOfflineGallery(8002)
    expect(rec?.status).toBe('completed')
    expect(rec?.downloadedPages).toBe(totalPages)
  })

  test('clearAllOfflineGalleries cancels running downloads and prevents orphan files (A4, B16, B24)', async () => {
    let releasePage1!: () => void
    const page1Gate = new Promise<void>((r) => {
      releasePage1 = r
    })
    let page1Started = false
    const downloadedPaths: string[] = []

    downloadHandler = async (_url, relPath) => {
      downloadedPaths.push(relPath)
      if (relPath === '8003/p0001.jpg') {
        page1Started = true
        await page1Gate
      }
      files.add(relPath)
      return true
    }

    downloadManager.startOfflineDownload(makeSeedDetail(8003, 5, 5))
    await waitFor(() => page1Started)

    store.clearAllOfflineGalleries()
    releasePage1()
    await new Promise((r) => setTimeout(r, 60))

    expect(store.getStoreState().offlineGalleries.length).toBe(0)
    expect(downloadedPaths).not.toContain('8003/p0002.jpg')
    expect(files.size).toBe(0)
  })

  test('stops download on 509.gif image limit error without saving quota image (A14, B21)', async () => {
    const savedPages: string[] = []
    downloadHandler = async (_url, relPath) => {
      savedPages.push(relPath)
      files.add(relPath)
      return true
    }
    scopedHttpHandler = async (url) => {
      if (url.includes('8004-2')) {
        return {
          status: 200,
          body: textToArrayBuffer(`<html><body><img id="img" src="https://ehgt.org/g/509.gif" />${' '.repeat(250)}</body></html>`),
        }
      }
      return {
        status: 200,
        body: textToArrayBuffer(`<html><body><img id="img" src="https://198-51-100-4.hath.network/h/ok.jpg" />${' '.repeat(250)}</body></html>`),
      }
    }

    downloadManager.startOfflineDownload(makeSeedDetail(8004, 4, 4))
    await waitFor(() => {
      const st = store.getOfflineGallery(8004)?.status
      return st === 'completed' || st === 'error'
    })

    const rec = store.getOfflineGallery(8004)
    expect(rec?.status).toBe('error')
    expect(rec?.error).toMatch(/limit|509/i)
    expect(rec?.downloadedPages).toBe(1)
    expect(savedPages).not.toContain('8004/p0002.jpg')
    expect(savedPages).not.toContain('8004/p0003.jpg')
  })

  test('deleting during resolveFullImageUrl does not create an orphan page file (B32)', async () => {
    let releaseResolve!: () => void
    const resolveGate = new Promise<void>((r) => {
      releaseResolve = r
    })
    let resolveStarted = false
    const downloadedPaths: string[] = []

    downloadHandler = async (_url, relPath) => {
      downloadedPaths.push(relPath)
      files.add(relPath)
      return true
    }
    scopedHttpHandler = async (url) => {
      if (url.includes('8005-1')) {
        resolveStarted = true
        await resolveGate
      }
      return {
        status: 200,
        body: textToArrayBuffer(`<html><body><img id="img" src="https://198-51-100-5.hath.network/h/ok.jpg" />${' '.repeat(250)}</body></html>`),
      }
    }

    downloadManager.startOfflineDownload(makeSeedDetail(8005, 2, 2))
    await waitFor(() => resolveStarted)

    downloadManager.deleteOfflineDownload(8005)
    releaseResolve()
    await new Promise((r) => setTimeout(r, 60))

    expect(downloadedPaths).not.toContain('8005/p0001.jpg')
    expect(files.size).toBe(0)
  })
})
