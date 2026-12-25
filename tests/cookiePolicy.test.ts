import { afterEach, describe, expect, mock, test } from 'bun:test'
import { canSendCookiesToUrl, getCookieHeaderForUrl } from '../src/services/cookiePolicy'

const TEST_COOKIE = 'ipb_member_id=12345; ipb_pass_hash=deadbeef; igneous=cafe1234; sk=abcd'

describe('canSendCookiesToUrl', () => {
  test('allows e-hentai.org and exhentai.org exact hosts and true subdomains over https', () => {
    expect(canSendCookiesToUrl('https://e-hentai.org/g/123/abc/')).toBe(true)
    expect(canSendCookiesToUrl('https://exhentai.org/s/deadbeef/123-1')).toBe(true)
    expect(canSendCookiesToUrl('https://s.exhentai.org/t/ab/cd/123_l.jpg')).toBe(true)
    expect(canSendCookiesToUrl('https://forums.e-hentai.org/index.php')).toBe(true)
    expect(canSendCookiesToUrl('https://upld.e-hentai.org/image_lookup.php')).toBe(true)
    expect(canSendCookiesToUrl('https://a.b.exhentai.org/fullimg/123')).toBe(true)
    expect(canSendCookiesToUrl('https://E-HENTAI.ORG/popular')).toBe(true)
  })

  test('rejects lookalike hosts, volunteer H@H nodes, and substring tricks', () => {
    expect(canSendCookiesToUrl('https://e-hentai.org.evil.example/image.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://evil-e-hentai.org/image.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://exhentai.org.evil.example/image.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://evil-exhentai.org/image.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://notexhentai.org/image.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://e-hentai.org@evil.example/image.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://evil.example/https://e-hentai.org/image.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://evil.example/?host=exhentai.org')).toBe(false)
    expect(canSendCookiesToUrl('https://123-45-67-89.hath.network:12345/h/abc/img.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://ehgt.org/t/ab/cd/123.jpg')).toBe(false)
  })

  test('rejects non-https schemes and malformed URLs', () => {
    expect(canSendCookiesToUrl('http://e-hentai.org/g/123/abc/')).toBe(false)
    expect(canSendCookiesToUrl('http://exhentai.org/')).toBe(false)
    expect(canSendCookiesToUrl('http://s.exhentai.org/t/123.jpg')).toBe(false)
    expect(canSendCookiesToUrl('local://123/p0001.jpg')).toBe(false)
    expect(canSendCookiesToUrl('not-a-url')).toBe(false)
    expect(canSendCookiesToUrl('')).toBe(false)
    expect(canSendCookiesToUrl('https://.e-hentai.org/img.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://e-hentai.org./img.jpg')).toBe(false)
    expect(canSendCookiesToUrl('https://a..e-hentai.org/img.jpg')).toBe(false)
  })

  test('getCookieHeaderForUrl returns cookie only for allowed hosts', () => {
    expect(getCookieHeaderForUrl('https://s.exhentai.org/t/1.jpg', TEST_COOKIE)).toBe(TEST_COOKIE)
    expect(getCookieHeaderForUrl('https://exhentai.org/fullimg/1', TEST_COOKIE)).toBe(TEST_COOKIE)
    expect(getCookieHeaderForUrl('https://1.2.3.4.hath.network:8443/h/x/1.jpg', TEST_COOKIE)).toBe('')
    expect(getCookieHeaderForUrl('https://e-hentai.org.evil.example/1.jpg', TEST_COOKIE)).toBe('')
    expect(getCookieHeaderForUrl('https://evil-e-hentai.org/1.jpg', TEST_COOKIE)).toBe('')
    expect(getCookieHeaderForUrl('http://exhentai.org/1.jpg', TEST_COOKIE)).toBe('')
  })

  test('customOrigin allows only exact https origin match', () => {
    expect(canSendCookiesToUrl('https://mirror.example.com/g/1/a/', 'https://mirror.example.com')).toBe(true)
    expect(canSendCookiesToUrl('https://sub.mirror.example.com/g/1/a/', 'https://mirror.example.com')).toBe(false)
    expect(canSendCookiesToUrl('https://mirror.example.com.evil.example/g/1/a/', 'https://mirror.example.com')).toBe(false)
    expect(canSendCookiesToUrl('http://mirror.example.com/g/1/a/', 'http://mirror.example.com')).toBe(false)
  })
})

describe('image request paths enforce cookie policy', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  test('imageCache, duo saveImageToPhotos, and nativeOfflineFiles strip cookies for non-EH hosts', async () => {
    const nativeDownloads: Array<{ url: string; relativePath: string; cookieHeader: string }> = []
    const nativeSaves: Array<{ imageUrl: string; cookieHeader: string }> = []
    const storage = new Map<string, string>()

    mock.module('app-duofold', () => ({
      DuoFold: class {
        getMetrics() {
          return { width: 400, height: 800, scale: 3, hasVerticalBar: false, folds: [] }
        }
        getStorage(key: string) {
          return storage.get(key)
        }
        setStorage(key: string, value: string) {
          storage.set(key, value)
        }
        removeStorage(key: string) {
          storage.delete(key)
        }
        setAppearanceMode() {}
        setPrivacyBlurEnabled() {}
        localFileExists() {
          return false
        }
        downloadFile(url: string, relativePath: string, cookieHeader: string) {
          nativeDownloads.push({ url, relativePath, cookieHeader })
          return Promise.resolve(true)
        }
        saveImageToPhotos(imageUrl: string, cookieHeader: string) {
          nativeSaves.push({ imageUrl, cookieHeader })
          return Promise.resolve('Saved to Photos')
        }
      },
    }))

    mock.module('nitro-ui-renderer/hybrids', () => ({
      ImageLoader: class {
        fn: () => Promise<ArrayBuffer>
        constructor(fn: () => Promise<ArrayBuffer>) {
          this.fn = fn
        }
        loadImage() {
          return this.fn()
        }
      },
    }))

    const sentHeaders: Record<string, Record<string, string>> = {}
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      sentHeaders[url] = (init?.headers ?? {}) as Record<string, string>
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })
    }) as typeof fetch

    const imageCache = await import('../src/services/imageCache')
    const duo = await import('../src/services/duo')

    imageCache.clearImageLoaderCache()
    imageCache.setImageCookieHeader(TEST_COOKIE)

    const hathUrl = 'https://198-51-100-10.hath.network:44300/h/abc/page.jpg'
    const lookalikeUrl = 'https://e-hentai.org.evil.example/page.jpg'
    const lookalikePrefixUrl = 'https://evil-e-hentai.org/page.jpg'
    const exThumbUrl = 'https://s.exhentai.org/t/ab/cd/123.jpg'
    const fullImgUrl = 'https://exhentai.org/fullimg/12345/67890'

    await (imageCache.getRemoteImageLoader(hathUrl) as any).loadImage()
    await (imageCache.getRemoteImageLoader(lookalikeUrl) as any).loadImage()
    await (imageCache.getRemoteImageLoader(lookalikePrefixUrl) as any).loadImage()
    await (imageCache.getRemoteImageLoader(exThumbUrl) as any).loadImage()

    expect(sentHeaders[hathUrl]?.Cookie).toBeUndefined()
    expect(sentHeaders[lookalikeUrl]?.Cookie).toBeUndefined()
    expect(sentHeaders[lookalikePrefixUrl]?.Cookie).toBeUndefined()
    expect(sentHeaders[exThumbUrl]?.Cookie).toBe(TEST_COOKIE)

    await duo.nativeOfflineFiles.download(hathUrl, '1/p0001.jpg', TEST_COOKIE)
    await duo.nativeOfflineFiles.download(lookalikeUrl, '1/p0002.jpg', TEST_COOKIE)
    await duo.nativeOfflineFiles.download(exThumbUrl, '1/cover.jpg', TEST_COOKIE)
    await duo.nativeOfflineFiles.download(fullImgUrl, '1/p0003.jpg', TEST_COOKIE)

    expect(nativeDownloads).toEqual([
      { url: hathUrl, relativePath: '1/p0001.jpg', cookieHeader: '' },
      { url: lookalikeUrl, relativePath: '1/p0002.jpg', cookieHeader: '' },
      { url: exThumbUrl, relativePath: '1/cover.jpg', cookieHeader: TEST_COOKIE },
      { url: fullImgUrl, relativePath: '1/p0003.jpg', cookieHeader: TEST_COOKIE },
    ])

    await duo.saveImageToPhotos(hathUrl, TEST_COOKIE)
    await duo.saveImageToPhotos(lookalikePrefixUrl, TEST_COOKIE)
    await duo.saveImageToPhotos(fullImgUrl, TEST_COOKIE)

    expect(nativeSaves).toEqual([
      { imageUrl: hathUrl, cookieHeader: '' },
      { imageUrl: lookalikePrefixUrl, cookieHeader: '' },
      { imageUrl: fullImgUrl, cookieHeader: TEST_COOKIE },
    ])

    const ehApi = await import('../src/services/ehApi')
    const htmlSentHeaders: Record<string, Record<string, string>> = {}
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      htmlSentHeaders[url] = (init?.headers ?? {}) as Record<string, string>
      const body = `<html><body><img id="img" src="${hathUrl}" />${' '.repeat(250)}</body></html>`
      return new Response(body, { status: 200 })
    }) as typeof fetch

    const allowedPageUrl = 'https://exhentai.org/s/deadbeef01/123-1'
    const evilPageUrl = 'https://e-hentai.org.evil.example/s/deadbeef01/123-2'

    const resolvedFromAllowed = await ehApi.resolveFullImageUrl(allowedPageUrl, TEST_COOKIE)
    expect(resolvedFromAllowed).toBe(hathUrl)
    expect(htmlSentHeaders[allowedPageUrl]?.Cookie).toBe(`nw=1; sl=dm_2; ${TEST_COOKIE}`)

    await ehApi.resolveFullImageUrl(evilPageUrl, TEST_COOKIE)
    expect(htmlSentHeaders[evilPageUrl]?.Cookie).toBeUndefined()

    const store = await import('../src/services/store')
    const downloadManager = await import('../src/services/downloadManager')
    store.updateSettings({
      ipbMemberId: '12345',
      ipbPassHash: 'deadbeef',
      igneous: 'cafe1234',
      sk: 'abcd',
      downloadOriginalByDefault: false,
    })

    nativeDownloads.length = 0
    downloadManager.startOfflineDownload({
      gid: 777,
      token: 'abcdef1234',
      url: 'https://exhentai.org/g/777/abcdef1234/',
      title: 'Offline Test Gallery',
      category: 'Manga',
      coverUrl: exThumbUrl,
      uploader: 'tester',
      publishTime: '2026-01-01 00:00',
      pageCount: 1,
      rating: 4.5,
      fileSize: '1 MB',
      favoritedCount: '1',
      tags: [],
      tagsByNamespace: {},
      comments: [],
      thumbnails: [
        {
          index: 0,
          pageUrl: allowedPageUrl,
          thumbUrl: exThumbUrl,
        },
      ],
      loadedThumbPages: 1,
    })

    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(nativeDownloads).toEqual([
      { url: exThumbUrl, relativePath: '777/cover.jpg', cookieHeader: TEST_COOKIE },
      { url: hathUrl, relativePath: '777/p0001.jpg', cookieHeader: '' },
    ])
  })
})
