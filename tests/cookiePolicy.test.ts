import { afterEach, describe, expect, mock, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

describe('image and API request paths enforce redirect-safe cookie policy', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  test('cookie-bearing image and API requests use native fetchScopedHttp while non-EH hosts stay on cookieless fetch', async () => {
    const nativeDownloads: Array<{ url: string; relativePath: string; cookieHeader: string }> = []
    const nativeSaves: Array<{ imageUrl: string; cookieHeader: string }> = []
    const nativeScopedHttpCalls: Array<{
      url: string
      method: string
      contentType: string
      accept: string
      bodyBase64: string
      cookieHeader: string
    }> = []
    const storage = new Map<string, string>()

    const hathUrl = 'https://198-51-100-10.hath.network:44300/h/abc/page.jpg'
    const lookalikeUrl = 'https://e-hentai.org.evil.example/page.jpg'
    const lookalikePrefixUrl = 'https://evil-e-hentai.org/page.jpg'
    const exThumbUrl = 'https://s.exhentai.org/t/ab/cd/123.jpg'
    const fullImgUrl = 'https://exhentai.org/fullimg/12345/67890'
    const retryUrl = 'https://exhentai.org/fullimg/retry-once'
    const failUrl = 'https://exhentai.org/fullimg/always-403'
    let retryAttempts = 0

    const sampleHtml = `<html><body><img id="img" src="${hathUrl}" />${' '.repeat(250)}</body></html>`
    const sampleJson = JSON.stringify({ rating_avg: 4.8 })
    const sampleImgBytesB64 = Buffer.from([1, 2, 3, 4]).toString('base64')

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
        fetchScopedHttp(
          url: string,
          method: string,
          contentType: string,
          accept: string,
          bodyBase64: string,
          cookieHeader: string,
        ) {
          nativeScopedHttpCalls.push({ url, method, contentType, accept, bodyBase64, cookieHeader })
          if (url === retryUrl) {
            retryAttempts += 1
            if (retryAttempts === 1) {
              return Promise.resolve({ status: 503, bodyBase64: '' })
            }
            return Promise.resolve({ status: 200, bodyBase64: sampleImgBytesB64 })
          }
          if (url === failUrl) {
            return Promise.resolve({ status: 403, bodyBase64: '' })
          }
          if (url.endsWith('/api.php')) {
            return Promise.resolve({ status: 200, bodyBase64: Buffer.from(sampleJson).toString('base64') })
          }
          if (url.includes('/s/') || url.includes('gallerypopups.php') || url.includes('image_lookup.php')) {
            return Promise.resolve({ status: 200, bodyBase64: Buffer.from(sampleHtml).toString('base64') })
          }
          return Promise.resolve({ status: 200, bodyBase64: sampleImgBytesB64 })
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

    const globalFetchHeaders: Record<string, Record<string, string>> = {}
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      globalFetchHeaders[url] = (init?.headers ?? {}) as Record<string, string>
      if (url.includes('/s/')) {
        return new Response(sampleHtml, { status: 200 })
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })
    }) as typeof fetch

    const imageCache = await import('../src/services/imageCache')
    const duo = await import('../src/services/duo')

    imageCache.clearImageLoaderCache()
    imageCache.setMaxImageRetries(1)
    imageCache.setImageCookieHeader(TEST_COOKIE)

    await (imageCache.getRemoteImageLoader(hathUrl) as any).loadImage()
    await (imageCache.getRemoteImageLoader(lookalikeUrl) as any).loadImage()
    await (imageCache.getRemoteImageLoader(lookalikePrefixUrl) as any).loadImage()
    const exThumbBytes: ArrayBuffer = await (imageCache.getRemoteImageLoader(exThumbUrl) as any).loadImage()
    const fullImgBytes: ArrayBuffer = await (imageCache.getRemoteImageLoader(fullImgUrl) as any).loadImage()

    expect(new Uint8Array(exThumbBytes)).toEqual(new Uint8Array([1, 2, 3, 4]))
    expect(new Uint8Array(fullImgBytes)).toEqual(new Uint8Array([1, 2, 3, 4]))

    expect(globalFetchHeaders[hathUrl]?.Cookie).toBeUndefined()
    expect(globalFetchHeaders[lookalikeUrl]?.Cookie).toBeUndefined()
    expect(globalFetchHeaders[lookalikePrefixUrl]?.Cookie).toBeUndefined()
    expect(globalFetchHeaders[exThumbUrl]).toBeUndefined()
    expect(globalFetchHeaders[fullImgUrl]).toBeUndefined()

    expect(nativeScopedHttpCalls.map((c) => [c.url, c.cookieHeader])).toEqual([
      [exThumbUrl, TEST_COOKIE],
      [fullImgUrl, TEST_COOKIE],
    ])

    const retriedBytes: ArrayBuffer = await (imageCache.getRemoteImageLoader(retryUrl) as any).loadImage()
    expect(new Uint8Array(retriedBytes)).toEqual(new Uint8Array([1, 2, 3, 4]))
    expect(retryAttempts).toBe(2)

    await expect((imageCache.getRemoteImageLoader(failUrl) as any).loadImage()).rejects.toThrow(
      `HTTP 403 for ${failUrl}`,
    )

    expect(imageCache.getRemoteImageLoader(exThumbUrl)).toBe(imageCache.getRemoteImageLoader(exThumbUrl))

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
    nativeScopedHttpCalls.length = 0

    const allowedPageUrl = 'https://exhentai.org/s/deadbeef01/123-1'
    const evilPageUrl = 'https://e-hentai.org.evil.example/s/deadbeef01/123-2'

    const resolvedFromAllowed = await ehApi.resolveFullImageUrl(allowedPageUrl, TEST_COOKIE)
    expect(resolvedFromAllowed).toBe(hathUrl)
    expect(globalFetchHeaders[allowedPageUrl]).toBeUndefined()

    await ehApi.resolveFullImageUrl(evilPageUrl, TEST_COOKIE)
    expect(globalFetchHeaders[evilPageUrl]?.Cookie).toBeUndefined()

    await ehApi.saveEHFavorite({
      gid: 123,
      token: 'abcdef1234',
      favcat: 0,
      useEx: true,
      cookieHeader: TEST_COOKIE,
    })
    await ehApi.rateGallery({
      gid: 123,
      token: 'abcdef1234',
      apiUid: 1,
      apiKey: 'k',
      stars: 5,
      useEx: true,
      cookieHeader: TEST_COOKIE,
    })
    await ehApi.searchByImageBase64({
      base64Jpeg: sampleImgBytesB64,
      useEx: true,
      cookieHeader: TEST_COOKIE,
    })

    expect(nativeScopedHttpCalls.map((c) => [c.method, c.url, c.cookieHeader])).toEqual([
      ['GET', allowedPageUrl, `nw=1; sl=dm_2; ${TEST_COOKIE}`],
      ['POST', 'https://exhentai.org/gallerypopups.php?gid=123&t=abcdef1234&act=addfav', `nw=1; sl=dm_2; ${TEST_COOKIE}`],
      ['POST', 'https://exhentai.org/api.php', `nw=1; sl=dm_2; ${TEST_COOKIE}`],
      ['POST', 'https://exhentai.org/upld/image_lookup.php', `nw=1; sl=dm_2; ${TEST_COOKIE}`],
    ])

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

describe('native Swift EHCookiePolicy local two-address redirect test', () => {
  test(
    '127.0.0.1 receives Cookie and 302 redirect to localhost strips Cookie, with no hook in production build',
    async () => {
    const receivedOnOrigin: Array<{ path: string; cookie: string | null }> = []
    const receivedOnTarget: Array<{ path: string; cookie: string | null }> = []
    const payload = 'synthetic-image-bytes'

    const targetServer = Bun.serve({
      hostname: 'localhost',
      port: 0,
      fetch(req) {
        const url = new URL(req.url)
        receivedOnTarget.push({ path: url.pathname, cookie: req.headers.get('cookie') })
        return new Response(payload, { status: 200, headers: { 'Content-Type': 'image/png' } })
      },
    })

    const originServer = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch(req) {
        const url = new URL(req.url)
        receivedOnOrigin.push({ path: url.pathname, cookie: req.headers.get('cookie') })
        if (url.pathname === '/fullimg/1') {
          return new Response(null, {
            status: 302,
            headers: { Location: `http://localhost:${targetServer.port}/h/abc/page.png` },
          })
        }
        if (url.pathname === '/same-allowed') {
          return new Response(null, {
            status: 302,
            headers: { Location: `http://127.0.0.1:${originServer.port}/same-allowed-final` },
          })
        }
        return new Response('same-host-ok', { status: 200 })
      },
    })

    const workDir = mkdtempSync(join(tmpdir(), 'jhentai-cookie-test-'))
    try {
      const swiftPolicyPath = join(import.meta.dir, '..', 'Modules', 'DuoFold', 'ios', 'EHCookiePolicy.swift')
      const testDriverPath = join(workDir, 'driver.swift')
      const testBinPath = join(workDir, 'driver')
      const prodDriverPath = join(workDir, 'prod_driver.swift')
      const prodBinPath = join(workDir, 'prod_driver')

      writeFileSync(
        testDriverPath,
        `import Foundation
@main
struct Driver {
  static func main() async throws {
    EHCookiePolicy.testAllowedHostOverride = "127.0.0.1"
    let args = CommandLine.arguments
    let redirectUrl = URL(string: args[1])!
    let sameHostUrl = URL(string: args[2])!
    let cookie = args[3]
    let r1 = try await EHCookiePolicy.fetchScopedHttp(
      url: redirectUrl,
      method: "GET",
      contentType: "",
      accept: "",
      bodyBase64: "",
      cookieHeader: cookie
    )
    let body1 = String(data: r1.data, encoding: .utf8) ?? ""
    guard r1.status == 200 && body1 == "${payload}" else {
      fputs("unexpected r1: \\(r1.status) \\(body1)\\n", stderr)
      exit(1)
    }
    let r2 = try await EHCookiePolicy.fetchScopedHttp(
      url: sameHostUrl,
      method: "GET",
      contentType: "",
      accept: "",
      bodyBase64: "",
      cookieHeader: cookie
    )
    let body2 = String(data: r2.data, encoding: .utf8) ?? ""
    guard r2.status == 200 && body2 == "same-host-ok" else {
      fputs("unexpected r2: \\(r2.status) \\(body2)\\n", stderr)
      exit(1)
    }
  }
}
`,
      )

      writeFileSync(
        prodDriverPath,
        `import Foundation
@main
struct ProdDriver {
  static func main() {
    guard !EHCookiePolicy.allowsCookies(for: URL(string: "http://127.0.0.1/fullimg/1")) else { exit(2) }
    guard !EHCookiePolicy.allowsCookies(for: URL(string: "https://127.0.0.1/fullimg/1")) else { exit(3) }
    guard !EHCookiePolicy.allowsCookies(for: URL(string: "https://e-hentai.org.evil.example/a.jpg")) else { exit(4) }
    guard !EHCookiePolicy.allowsCookies(for: URL(string: "https://evil-e-hentai.org/a.jpg")) else { exit(5) }
    guard EHCookiePolicy.allowsCookies(for: URL(string: "https://exhentai.org/fullimg/1")) else { exit(6) }
    guard EHCookiePolicy.allowsCookies(for: URL(string: "https://s.exhentai.org/t/1.jpg")) else { exit(7) }
  }
}
`,
      )

      const compileTest = Bun.spawn(
        ['swiftc', '-DJHENTAI_COOKIE_REDIRECT_TEST', '-parse-as-library', swiftPolicyPath, testDriverPath, '-o', testBinPath],
        { stderr: 'pipe' },
      )
      expect(await compileTest.exited).toBe(0)

      const runTest = Bun.spawn(
        [
          testBinPath,
          `http://127.0.0.1:${originServer.port}/fullimg/1`,
          `http://127.0.0.1:${originServer.port}/same-allowed`,
          TEST_COOKIE,
        ],
        { stderr: 'pipe' },
      )
      expect(await runTest.exited).toBe(0)

      expect(receivedOnOrigin).toEqual([
        { path: '/fullimg/1', cookie: TEST_COOKIE },
        { path: '/same-allowed', cookie: TEST_COOKIE },
        { path: '/same-allowed-final', cookie: TEST_COOKIE },
      ])
      expect(receivedOnTarget).toEqual([{ path: '/h/abc/page.png', cookie: null }])

      const compileProd = Bun.spawn(
        ['swiftc', '-parse-as-library', swiftPolicyPath, prodDriverPath, '-o', prodBinPath],
        { stderr: 'pipe' },
      )
      expect(await compileProd.exited).toBe(0)
      const runProd = Bun.spawn([prodBinPath], { stderr: 'pipe' })
      expect(await runProd.exited).toBe(0)
    } finally {
      originServer.stop(true)
      targetServer.stop(true)
      rmSync(workDir, { recursive: true, force: true })
    }
    },
    30000,
  )
})
