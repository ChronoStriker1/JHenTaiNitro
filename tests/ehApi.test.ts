import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'

function textToArrayBuffer(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}

const scopedHttpCalls: Array<{
  url: string
  method: string
  cookieHeader: string
  allowedOrigin: string
}> = []

let scopedHttpHandler: (url: string, method: string) => { status: number; body: ArrayBuffer } = () => ({
  status: 200,
  body: textToArrayBuffer('<html></html>'),
})

function installMocks() {
  mock.module('app-duofold', () => ({
    DuoFold: class {
      getMetrics() {
        return { width: 400, height: 800, scale: 3, hasVerticalBar: false, folds: [] }
      }
      getStorage() {
        return undefined
      }
      setStorage() {}
      removeStorage() {}
      setAppearanceMode() {}
      setPrivacyBlurEnabled() {}
      localFileExists() {
        return false
      }
      downloadFile() {
        return Promise.resolve(true)
      }
      saveImageToPhotos() {
        return Promise.resolve('Saved to Photos')
      }
      fetchScopedHttp(
        url: string,
        method: string,
        _contentType: string,
        _accept: string,
        _bodyBase64: string,
        cookieHeader: string,
        allowedOrigin: string,
      ) {
        scopedHttpCalls.push({ url, method, cookieHeader, allowedOrigin })
        return Promise.resolve(scopedHttpHandler(url, method))
      }
    },
  }))

  mock.module('nitro-ui-renderer/hybrids', () => ({
    ImageLoader: class {
      fn: () => Promise<any>
      constructor(fn: () => Promise<any>) {
        this.fn = fn
      }
      async loadImage() {
        const res = await this.fn()
        if (res instanceof ArrayBuffer) {
          return {
            width: 2000,
            height: 150,
            cropAsync: async (x0: number, y0: number, x1: number, y1: number) => ({
              x0,
              y0,
              x1,
              y1,
            }),
          }
        }
        return res
      }
    },
  }))
}

installMocks()
const ehApi = await import('../src/services/ehApi')
const imageCache = await import('../src/services/imageCache')

describe('ehApi entity decoding (B33, B34)', () => {
  beforeEach(installMocks)

  test('does not double-decode &amp; entities in titles and comments', () => {
    const html = `
      <html>
        <h1 id="gn">A &amp;lt;b&amp;gt; Title &amp;amp; Test</h1>
        <div class="c1">
          <a name="comment_1"></a>
          <div class="c3">Posted on 2026-01-01 by: <a>Alice</a></div>
          <div class="c6">Use &amp;lt;b&amp;gt;tags&amp;lt;/b&amp;gt; safely</div>
        </div>
      </html>
    `
    const detail = ehApi.parseGalleryDetailHtml(html, 1, 'abcdef1234', 'https://e-hentai.org/g/1/abcdef1234/', 0)
    expect(detail.title).toBe('A &lt;b&gt; Title &amp; Test')
    expect(detail.comments[0]?.text).toBe('Use &lt;b&gt;tags&lt;/b&gt; safely')
  })

  test('decodes decimal and hex numeric entities above 0xFFFF with fromCodePoint', () => {
    const html = `
      <html>
        <h1 id="gn">Smile &#128512; and &#x1F600;</h1>
        <div class="c1">
          <a name="comment_2"></a>
          <div class="c3">Posted on 2026-01-01 by: <a>Bob</a></div>
          <div class="c6">Emoji &#128512; &#x1F680;</div>
        </div>
      </html>
    `
    const detail = ehApi.parseGalleryDetailHtml(html, 2, 'abcdef1234', 'https://e-hentai.org/g/2/abcdef1234/', 0)
    expect(detail.title).toBe('Smile 😀 and 😀')
    expect(detail.comments[0]?.text).toBe('Emoji 😀 🚀')
  })
})

describe('ehApi custom origin rewriting and ranklist/archive/versions (A5)', () => {
  beforeEach(installMocks)
  afterEach(() => {
    ehApi.setCustomOrigin('')
    scopedHttpCalls.length = 0
  })

  test('rewrites e-hentai links to custom origin and accepts custom origin links in feed and detail', () => {
    const mirror = 'https://mirror.example.com:8443'
    ehApi.setCustomOrigin(mirror)

    const feedHtml = `
      <div class="gl1t">
        <a href="https://e-hentai.org/g/101/aaaaaaaaaa/"><div class="glink">Original Link Gallery</div></a>
        <div class="cs">Manga</div>
      </div>
      <div class="gl1t">
        <a href="${mirror}/g/102/bbbbbbbbbb/"><div class="glink">Mirror Link Gallery</div></a>
        <div class="cs">Doujinshi</div>
      </div>
    `
    const feed = ehApi.parseGalleryListHtml(feedHtml)
    expect(feed.galleries.map((g) => g.url)).toEqual([
      `${mirror}/g/101/aaaaaaaaaa/`,
      `${mirror}/g/102/bbbbbbbbbb/`,
    ])

    const detailHtml = `
      <html>
        <h1 id="gn">Mirror Detail</h1>
        <tr><td class="gdt1">Parent:</td><td class="gdt2"><a href="https://e-hentai.org/g/90/0000000000/">90</a></td></tr>
        <a onclick="return popUp('https://e-hentai.org/archiver.php?gid=101&token=aaaaaaaaaa&or=abc',480,320)">Archive Download</a>
        <div id="gnd">
          <a href="${mirror}/g/103/cccccccccc/">Newer Mirror</a>, added 2026-01-02
          <a href="https://exhentai.org/g/104/dddddddddd/">Newer Ex</a>, added 2026-01-03
        </div>
        <div id="gdt">
          <a href="https://e-hentai.org/s/1111111111/101-1"><img src="${mirror}/t/1.jpg" /></a>
          <a href="${mirror}/s/2222222222/101-2"><img src="${mirror}/t/2.jpg" /></a>
        </div>
        <div id="cdiv"></div>
      </html>
    `
    const detail = ehApi.parseGalleryDetailHtml(detailHtml, 101, 'aaaaaaaaaa', `${mirror}/g/101/aaaaaaaaaa/`, 0)
    expect(detail.archiveUrl).toBe(`${mirror}/archiver.php?gid=101&token=aaaaaaaaaa&or=abc`)
    expect(detail.parentUrl).toBe(`${mirror}/g/90/0000000000/`)
    expect(detail.newerVersions?.map((v) => v.url)).toEqual([
      `${mirror}/g/103/cccccccccc/`,
      `${mirror}/g/104/dddddddddd/`,
    ])
    expect(detail.thumbnails.map((t) => t.pageUrl)).toEqual([
      `${mirror}/s/1111111111/101-1`,
      `${mirror}/s/2222222222/101-2`,
    ])

    const mirrorArchiveHtml = `
      <html>
        <h1 id="gn">Mirror Archive</h1>
        <a onclick="return popUp('${mirror}/archiver.php?gid=102&token=bbbbbbbbbb&or=xyz',480,320)">Archive</a>
      </html>
    `
    const detail2 = ehApi.parseGalleryDetailHtml(mirrorArchiveHtml, 102, 'bbbbbbbbbb', `${mirror}/g/102/bbbbbbbbbb/`, 0)
    expect(detail2.archiveUrl).toBe(`${mirror}/archiver.php?gid=102&token=bbbbbbbbbb&or=xyz`)
  })

  test('routes ranklist toplist.php through custom origin', async () => {
    const mirror = 'https://mirror.example.com:8443'
    ehApi.setCustomOrigin(mirror)
    scopedHttpHandler = () => ({
      status: 200,
      body: textToArrayBuffer(
        `<div class="gl1t"><a href="${mirror}/g/55/1234567890/"><div class="glink">Top 1</div></a></div>${' '.repeat(250)}`,
      ),
    })

    const res = await ehApi.fetchFeed({ source: 'ranklist', ranklistType: 'yesterday' })
    expect(res.galleries.length).toBe(1)
    expect(scopedHttpCalls[0]?.url).toBe(`${mirror}/toplist.php?tl=15`)
  })
})

describe('ehApi 509 image limit detection (A14, B21)', () => {
  beforeEach(installMocks)
  afterEach(() => {
    ehApi.setCustomOrigin('')
    scopedHttpCalls.length = 0
  })

  test('rejects 509.gif image limit notice and does not cache it', async () => {
    let callCount = 0
    scopedHttpHandler = () => {
      callCount += 1
      if (callCount === 1) {
        return {
          status: 200,
          body: textToArrayBuffer(`<html><body><img id="img" src="https://ehgt.org/g/509.gif" />${' '.repeat(250)}</body></html>`),
        }
      }
      return {
        status: 200,
        body: textToArrayBuffer(`<html><body><img id="img" src="https://198-51-100-5.hath.network/h/real/page.jpg" />${' '.repeat(250)}</body></html>`),
      }
    }

    const pageUrl = 'https://e-hentai.org/s/509test0001/999-1'
    await expect(ehApi.resolveFullImageUrl(pageUrl)).rejects.toThrow(/limit|509/i)

    const second = await ehApi.resolveFullImageUrl(pageUrl)
    expect(second).toBe('https://198-51-100-5.hath.network/h/real/page.jpg')
    expect(callCount).toBe(2)
  })
})

describe('ehApi tag formatting and search history extraction (B28)', () => {
  test('does not double-wrap already formatted tags and extracts clean tags from history', () => {
    expect(ehApi.formatTagForSearch('female:dark skin')).toBe('female:"dark skin$"')
    expect(ehApi.formatTagForSearch('female:"dark skin$"')).toBe('female:"dark skin$"')
    expect(ehApi.formatTagForSearch('male:glasses$')).toBe('male:glasses$')
    expect(ehApi.formatTagForSearch('"blue archive"')).toBe('"blue archive"')
    expect(
      ehApi.extractTagsFromSearchHistory([
        'female:"dark skin$" language:english$',
        '-male:glasses$',
        'plain title search',
      ]),
    ).toEqual(['female:dark skin', 'language:english', 'male:glasses'])
  })
})

describe('imageCache sprite strip failure eviction and bound (A17, B22)', () => {
  const originalFetch = globalThis.fetch

  beforeEach(installMocks)
  afterEach(() => {
    globalThis.fetch = originalFetch
    imageCache.clearImageLoaderCache()
    imageCache.setMaxImageRetries(0)
  })

  test('evicts failed sprite strip promise so later load succeeds and bounds strip map', async () => {
    imageCache.clearImageLoaderCache()
    imageCache.setMaxImageRetries(0)
    imageCache.setImageCookieHeader('')

    let failFirst = true
    const fetchedUrls: string[] = []
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      fetchedUrls.push(url)
      if (failFirst) {
        failFirst = false
        return new Response(null, { status: 503 })
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })
    }) as typeof fetch

    const stripUrl = 'https://ehgt.org/m/sprite_retry_test.jpg'
    const thumbA = {
      index: 0,
      pageUrl: 'https://e-hentai.org/s/aaaa/1-1',
      thumbUrl: stripUrl,
      spriteOffsetX: 0,
      spriteWidth: 100,
      spriteHeight: 150,
    }
    const thumbB = {
      index: 1,
      pageUrl: 'https://e-hentai.org/s/bbbb/1-2',
      thumbUrl: stripUrl,
      spriteOffsetX: 100,
      spriteWidth: 100,
      spriteHeight: 150,
    }

    const loaderA = imageCache.getThumbImageLoader(thumbA) as any
    await expect(loaderA.loadImage()).rejects.toThrow(/HTTP 503/)

    const loaderB = imageCache.getThumbImageLoader(thumbB) as any
    const cropped = await loaderB.loadImage()
    expect(cropped).toEqual({ x0: 100, y0: 0, x1: 200, y1: 150 })
    expect(fetchedUrls.filter((u) => u === stripUrl).length).toBe(2)

    for (let i = 0; i < 45; i++) {
      const url = `https://ehgt.org/m/strip_${i}.jpg`
      const l = imageCache.getThumbImageLoader({
        index: i,
        pageUrl: `https://e-hentai.org/s/abcd/${i}-1`,
        thumbUrl: url,
        spriteOffsetX: 0,
        spriteWidth: 100,
        spriteHeight: 150,
      }) as any
      await l.loadImage()
    }

    const beforeReFetch = fetchedUrls.filter((u) => u === 'https://ehgt.org/m/strip_0.jpg').length
    const secondThumbOnStrip0 = imageCache.getThumbImageLoader({
      index: 99,
      pageUrl: 'https://e-hentai.org/s/abcd/99-1',
      thumbUrl: 'https://ehgt.org/m/strip_0.jpg',
      spriteOffsetX: 100,
      spriteWidth: 100,
      spriteHeight: 150,
    }) as any
    await secondThumbOnStrip0.loadImage()
    const afterReFetch = fetchedUrls.filter((u) => u === 'https://ehgt.org/m/strip_0.jpg').length
    expect(afterReFetch).toBe(beforeReFetch + 1)
  })
})
