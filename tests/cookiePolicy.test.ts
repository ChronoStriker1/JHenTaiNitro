import { afterEach, describe, expect, mock, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  canSendCookiesToUrl,
  getCookieHeaderForUrl,
  setAllowedCustomOrigin,
} from '../src/services/cookiePolicy'

const TEST_COOKIE = 'ipb_member_id=12345; ipb_pass_hash=deadbeef; igneous=cafe1234; sk=abcd'

function textToArrayBuffer(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}

function bytesToArrayBuffer(values: number[]): ArrayBuffer {
  const bytes = new Uint8Array(values)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}

describe('canSendCookiesToUrl', () => {
  afterEach(() => {
    setAllowedCustomOrigin('')
  })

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

  test('customOrigin allows only exact https scheme + host + port match', () => {
    expect(canSendCookiesToUrl('https://mirror.example.com/g/1/a/', 'https://mirror.example.com')).toBe(true)
    expect(canSendCookiesToUrl('https://mirror.example.com:443/g/1/a/', 'https://mirror.example.com')).toBe(true)
    expect(canSendCookiesToUrl('https://mirror.example.com:8443/g/1/a/', 'https://mirror.example.com:8443')).toBe(true)
    expect(canSendCookiesToUrl('https://mirror.example.com:8444/g/1/a/', 'https://mirror.example.com:8443')).toBe(false)
    expect(canSendCookiesToUrl('https://mirror.example.com:8443/g/1/a/', 'https://mirror.example.com')).toBe(false)
    expect(canSendCookiesToUrl('https://sub.mirror.example.com/g/1/a/', 'https://mirror.example.com')).toBe(false)
    expect(canSendCookiesToUrl('https://mirror.example.com.evil.example/g/1/a/', 'https://mirror.example.com')).toBe(false)
    expect(canSendCookiesToUrl('https://evil-mirror.example.com/g/1/a/', 'https://mirror.example.com')).toBe(false)
    expect(canSendCookiesToUrl('http://mirror.example.com/g/1/a/', 'https://mirror.example.com')).toBe(false)
    expect(canSendCookiesToUrl('http://mirror.example.com/g/1/a/', 'http://mirror.example.com')).toBe(false)
  })
})

describe('image and API request paths enforce redirect-safe cookie policy', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
    setAllowedCustomOrigin('')
  })

  test('cookie-bearing image, API, download, and Save to Photos requests respect built-in hosts and custom https origin', async () => {
    const nativeDownloads: Array<{
      url: string
      relativePath: string
      cookieHeader: string
      allowedOrigin: string
    }> = []
    const nativeSaves: Array<{ imageUrl: string; cookieHeader: string; allowedOrigin: string }> = []
    const nativeScopedHttpCalls: Array<{
      url: string
      method: string
      contentType: string
      accept: string
      bodyBase64: string
      cookieHeader: string
      allowedOrigin: string
    }> = []
    const storage = new Map<string, string>()

    const hathUrl = 'https://198-51-100-10.hath.network:44300/h/abc/page.jpg'
    const lookalikeUrl = 'https://e-hentai.org.evil.example/page.jpg'
    const lookalikePrefixUrl = 'https://evil-e-hentai.org/page.jpg'
    const exThumbUrl = 'https://s.exhentai.org/t/ab/cd/123.jpg'
    const fullImgUrl = 'https://exhentai.org/fullimg/12345/67890'
    const retryUrl = 'https://exhentai.org/fullimg/retry-once'
    const failUrl = 'https://exhentai.org/fullimg/always-403'
    const customOrigin = 'https://mirror.example.com:8443'
    const customImgUrl = `${customOrigin}/img/1.png`
    const customWrongPortUrl = 'https://mirror.example.com:8444/img/1.png'
    const customSubdomainUrl = 'https://sub.mirror.example.com:8443/img/1.png'
    let retryAttempts = 0

    const sampleHtml = `<html><body><img id="img" src="${hathUrl}" />${' '.repeat(250)}</body></html>`
    const sampleJson = JSON.stringify({ rating_avg: 4.8 })
    const sampleImgBytes = [1, 2, 3, 4]
    const sampleImgBytesB64 = Buffer.from(sampleImgBytes).toString('base64')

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
        downloadFile(url: string, relativePath: string, cookieHeader: string, allowedOrigin: string) {
          nativeDownloads.push({ url, relativePath, cookieHeader, allowedOrigin })
          return Promise.resolve(true)
        }
        saveImageToPhotos(imageUrl: string, cookieHeader: string, allowedOrigin: string) {
          nativeSaves.push({ imageUrl, cookieHeader, allowedOrigin })
          return Promise.resolve('Saved to Photos')
        }
        fetchScopedHttp(
          url: string,
          method: string,
          contentType: string,
          accept: string,
          bodyBase64: string,
          cookieHeader: string,
          allowedOrigin: string,
        ) {
          nativeScopedHttpCalls.push({
            url,
            method,
            contentType,
            accept,
            bodyBase64,
            cookieHeader,
            allowedOrigin,
          })
          if (url === retryUrl) {
            retryAttempts += 1
            if (retryAttempts === 1) {
              return Promise.resolve({ status: 503, body: bytesToArrayBuffer([]) })
            }
            return Promise.resolve({ status: 200, body: bytesToArrayBuffer(sampleImgBytes) })
          }
          if (url === failUrl) {
            return Promise.resolve({ status: 403, body: bytesToArrayBuffer([]) })
          }
          if (url.endsWith('/api.php')) {
            return Promise.resolve({ status: 200, body: textToArrayBuffer(sampleJson) })
          }
          if (url.includes('/s/') || url.includes('gallerypopups.php') || url.includes('image_lookup.php')) {
            return Promise.resolve({ status: 200, body: textToArrayBuffer(sampleHtml) })
          }
          return Promise.resolve({ status: 200, body: bytesToArrayBuffer(sampleImgBytes) })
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
      return new Response(new Uint8Array(sampleImgBytes), { status: 200 })
    }) as typeof fetch

    const imageCache = await import('../src/services/imageCache')
    const duo = await import('../src/services/duo')
    const ehApi = await import('../src/services/ehApi')

    ehApi.setCustomOrigin('')
    imageCache.clearImageLoaderCache()
    imageCache.setMaxImageRetries(1)
    imageCache.setImageCookieHeader(TEST_COOKIE)

    await (imageCache.getRemoteImageLoader(hathUrl) as any).loadImage()
    await (imageCache.getRemoteImageLoader(lookalikeUrl) as any).loadImage()
    await (imageCache.getRemoteImageLoader(lookalikePrefixUrl) as any).loadImage()
    const exThumbBytes: ArrayBuffer = await (imageCache.getRemoteImageLoader(exThumbUrl) as any).loadImage()
    const fullImgBytes: ArrayBuffer = await (imageCache.getRemoteImageLoader(fullImgUrl) as any).loadImage()

    expect(new Uint8Array(exThumbBytes)).toEqual(new Uint8Array(sampleImgBytes))
    expect(new Uint8Array(fullImgBytes)).toEqual(new Uint8Array(sampleImgBytes))

    expect(globalFetchHeaders[hathUrl]?.Cookie).toBeUndefined()
    expect(globalFetchHeaders[lookalikeUrl]?.Cookie).toBeUndefined()
    expect(globalFetchHeaders[lookalikePrefixUrl]?.Cookie).toBeUndefined()
    expect(globalFetchHeaders[exThumbUrl]).toBeUndefined()
    expect(globalFetchHeaders[fullImgUrl]).toBeUndefined()

    expect(nativeScopedHttpCalls.map((c) => [c.url, c.cookieHeader, c.allowedOrigin])).toEqual([
      [exThumbUrl, TEST_COOKIE, ''],
      [fullImgUrl, TEST_COOKIE, ''],
    ])

    const retriedBytes: ArrayBuffer = await (imageCache.getRemoteImageLoader(retryUrl) as any).loadImage()
    expect(new Uint8Array(retriedBytes)).toEqual(new Uint8Array(sampleImgBytes))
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
      { url: hathUrl, relativePath: '1/p0001.jpg', cookieHeader: '', allowedOrigin: '' },
      { url: lookalikeUrl, relativePath: '1/p0002.jpg', cookieHeader: '', allowedOrigin: '' },
      { url: exThumbUrl, relativePath: '1/cover.jpg', cookieHeader: TEST_COOKIE, allowedOrigin: '' },
      { url: fullImgUrl, relativePath: '1/p0003.jpg', cookieHeader: TEST_COOKIE, allowedOrigin: '' },
    ])

    await duo.saveImageToPhotos(hathUrl, TEST_COOKIE)
    await duo.saveImageToPhotos(lookalikePrefixUrl, TEST_COOKIE)
    await duo.saveImageToPhotos(fullImgUrl, TEST_COOKIE)

    expect(nativeSaves).toEqual([
      { imageUrl: hathUrl, cookieHeader: '', allowedOrigin: '' },
      { imageUrl: lookalikePrefixUrl, cookieHeader: '', allowedOrigin: '' },
      { imageUrl: fullImgUrl, cookieHeader: TEST_COOKIE, allowedOrigin: '' },
    ])

    nativeScopedHttpCalls.length = 0
    ehApi.setCustomOrigin(customOrigin)
    imageCache.clearImageLoaderCache()

    await (imageCache.getRemoteImageLoader(customImgUrl) as any).loadImage()
    await (imageCache.getRemoteImageLoader(customWrongPortUrl) as any).loadImage()
    await (imageCache.getRemoteImageLoader(customSubdomainUrl) as any).loadImage()

    expect(globalFetchHeaders[customImgUrl]).toBeUndefined()
    expect(globalFetchHeaders[customWrongPortUrl]?.Cookie).toBeUndefined()
    expect(globalFetchHeaders[customSubdomainUrl]?.Cookie).toBeUndefined()
    expect(nativeScopedHttpCalls.map((c) => [c.url, c.cookieHeader, c.allowedOrigin])).toEqual([
      [customImgUrl, TEST_COOKIE, customOrigin],
    ])

    nativeDownloads.length = 0
    nativeSaves.length = 0
    await duo.nativeOfflineFiles.download(customImgUrl, '2/p0001.jpg', TEST_COOKIE)
    await duo.nativeOfflineFiles.download(customWrongPortUrl, '2/p0002.jpg', TEST_COOKIE)
    await duo.saveImageToPhotos(customImgUrl, TEST_COOKIE)
    await duo.saveImageToPhotos(customSubdomainUrl, TEST_COOKIE)

    expect(nativeDownloads).toEqual([
      { url: customImgUrl, relativePath: '2/p0001.jpg', cookieHeader: TEST_COOKIE, allowedOrigin: customOrigin },
      { url: customWrongPortUrl, relativePath: '2/p0002.jpg', cookieHeader: '', allowedOrigin: customOrigin },
    ])
    expect(nativeSaves).toEqual([
      { imageUrl: customImgUrl, cookieHeader: TEST_COOKIE, allowedOrigin: customOrigin },
      { imageUrl: customSubdomainUrl, cookieHeader: '', allowedOrigin: customOrigin },
    ])

    nativeScopedHttpCalls.length = 0
    const customPageUrl = `${customOrigin}/s/deadbeef01/123-9`
    await ehApi.resolveFullImageUrl(customPageUrl, TEST_COOKIE)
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
    expect(nativeScopedHttpCalls.map((c) => [c.method, c.url, c.cookieHeader, c.allowedOrigin])).toEqual([
      ['GET', customPageUrl, `nw=1; sl=dm_2; ${TEST_COOKIE}`, customOrigin],
      ['POST', `${customOrigin}/gallerypopups.php?gid=123&t=abcdef1234&act=addfav`, `nw=1; sl=dm_2; ${TEST_COOKIE}`, customOrigin],
      ['POST', `${customOrigin}/api.php`, `nw=1; sl=dm_2; ${TEST_COOKIE}`, customOrigin],
    ])

    ehApi.setCustomOrigin('')
    nativeScopedHttpCalls.length = 0

    const allowedPageUrl = 'https://exhentai.org/s/deadbeef01/123-1'
    const evilPageUrl = 'https://e-hentai.org.evil.example/s/deadbeef01/123-2'

    const resolvedFromAllowed = await ehApi.resolveFullImageUrl(allowedPageUrl, TEST_COOKIE)
    expect(resolvedFromAllowed).toBe(hathUrl)
    expect(globalFetchHeaders[allowedPageUrl]).toBeUndefined()

    await ehApi.resolveFullImageUrl(evilPageUrl, TEST_COOKIE)
    expect(globalFetchHeaders[evilPageUrl]?.Cookie).toBeUndefined()

    await ehApi.searchByImageBase64({
      base64Jpeg: sampleImgBytesB64,
      useEx: true,
      cookieHeader: TEST_COOKIE,
    })
    expect(nativeScopedHttpCalls.map((c) => [c.method, c.url, c.cookieHeader])).toEqual([
      ['GET', allowedPageUrl, `nw=1; sl=dm_2; ${TEST_COOKIE}`],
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
      customDomain: '',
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
      { url: exThumbUrl, relativePath: '777/cover.jpg', cookieHeader: TEST_COOKIE, allowedOrigin: '' },
      { url: hathUrl, relativePath: '777/p0001.jpg', cookieHeader: '', allowedOrigin: '' },
    ])
  })
})

describe('native Swift EHCookiePolicy local two-address redirect and custom origin test', () => {
  test(
    '127.0.0.1 receives Cookie, 302 redirect to localhost strips Cookie, and production policy enforces exact https custom origin',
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
      cookieHeader: cookie,
      allowedOrigin: ""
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
      cookieHeader: cookie,
      allowedOrigin: ""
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

    let custom = "https://mirror.example.com:8443"
    guard EHCookiePolicy.allowsCookies(for: URL(string: "https://mirror.example.com:8443/g/1/a/"), allowedOrigin: custom) else { exit(8) }
    guard !EHCookiePolicy.allowsCookies(for: URL(string: "https://mirror.example.com:8444/g/1/a/"), allowedOrigin: custom) else { exit(9) }
    guard !EHCookiePolicy.allowsCookies(for: URL(string: "http://mirror.example.com:8443/g/1/a/"), allowedOrigin: custom) else { exit(10) }
    guard !EHCookiePolicy.allowsCookies(for: URL(string: "https://sub.mirror.example.com:8443/g/1/a/"), allowedOrigin: custom) else { exit(11) }
    guard !EHCookiePolicy.allowsCookies(for: URL(string: "https://mirror.example.com.evil.example:8443/g/1/a/"), allowedOrigin: custom) else { exit(12) }
    guard !EHCookiePolicy.allowsCookies(for: URL(string: "http://mirror.example.com:8443/g/1/a/"), allowedOrigin: "http://mirror.example.com:8443") else { exit(13) }
    guard EHCookiePolicy.allowsCookies(for: URL(string: "https://mirror.example.com:443/g/1/a/"), allowedOrigin: "https://mirror.example.com") else { exit(14) }

    let delegate = SafeCookieRedirectDelegate(cookieHeader: "ipb_member_id=1", allowedOrigin: custom)
    let session = URLSession(configuration: .ephemeral)
    let task = session.dataTask(with: URL(string: "https://mirror.example.com:8443/fullimg/1")!)
    let resp = HTTPURLResponse(url: URL(string: "https://mirror.example.com:8443/fullimg/1")!, statusCode: 302, httpVersion: nil, headerFields: nil)!

    var outExternal: URLRequest?
    var reqExternal = URLRequest(url: URL(string: "https://127.0.0.1:8444/h/abc/img.jpg")!)
    reqExternal.setValue("ipb_member_id=1", forHTTPHeaderField: "Cookie")
    delegate.urlSession(session, task: task, willPerformHTTPRedirection: resp, newRequest: reqExternal) { outExternal = $0 }
    guard outExternal?.value(forHTTPHeaderField: "Cookie") == nil else { exit(15) }

    var outSame: URLRequest?
    let reqSame = URLRequest(url: URL(string: "https://mirror.example.com:8443/next")!)
    delegate.urlSession(session, task: task, willPerformHTTPRedirection: resp, newRequest: reqSame) { outSame = $0 }
    guard outSame?.value(forHTTPHeaderField: "Cookie") == "ipb_member_id=1" else { exit(16) }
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
