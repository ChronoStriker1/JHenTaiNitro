export interface GallerySummary {
  gid: number
  token: string
  url: string
  title: string
  category: string
  coverUrl: string
  uploader: string
  publishTime: string
  pageCount: number
  rating: number
  language?: string
  tags: string[]
}

export interface GalleryPageThumb {
  index: number
  pageUrl: string
  thumbUrl: string
  spriteOffsetX?: number
  spriteWidth?: number
  spriteHeight?: number
}

export interface GalleryComment {
  id: string
  author: string
  time: string
  score: string
  isUploader: boolean
  text: string
}

export interface GalleryDetail extends GallerySummary {
  japaneseTitle?: string
  fileSize: string
  favoritedCount: string
  tagsByNamespace: Record<string, string[]>
  comments: GalleryComment[]
  thumbnails: GalleryPageThumb[]
  loadedThumbPages: number
}

export interface GalleryFeedResult {
  galleries: GallerySummary[]
  nextGid?: string
}

export const CATEGORY_COLORS: Record<string, string> = {
  Doujinshi: '#c0463d',
  Manga: '#db6c24',
  'Artist CG': '#d38f1d',
  'Game CG': '#4f8f54',
  Western: '#8d8b3e',
  'Non-H': '#438eb9',
  'Image Set': '#5468b8',
  Cosplay: '#8454b8',
  'Asian Porn': '#b85499',
  Misc: '#737985',
}

export function getCategoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? '#737985'
}

export type FeedSource = 'popular' | 'latest' | 'manga' | 'doujinshi' | 'artistcg'

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .trim()
}

function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
}

function parseRatingFromStyle(style: string): number {
  // E-Hentai star sprite background-position: -Xpx -Ypx
  const m = style.match(/background-position\s*:\s*(-?\d+)px\s+(-?\d+)px/i)
  if (!m) return 0
  const x = parseInt(m[1], 10)
  const y = parseInt(m[2], 10)
  let score = 5 + x / 16
  if (y <= -20) score -= 0.5
  return Math.max(0, Math.min(5, Math.round(score * 10) / 10))
}

function baseOrigin(useEx: boolean): string {
  return useEx ? 'https://exhentai.org' : 'https://e-hentai.org'
}

async function fetchHtml(url: string, cookieHeader?: string): Promise<string> {
  const headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  }
  // Force extended/compact list with inline thumbnails + skip adult warning cookie
  const baseCookies = 'nw=1; sl=dm_2'
  headers['Cookie'] = cookieHeader ? `${baseCookies}; ${cookieHeader}` : baseCookies

  const res = await fetch(url, { headers })
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`)
  }
  const text = await res.text()
  if (text.length < 200 && url.includes('exhentai.org')) {
    throw new Error('ExHentai returned empty response. Check your cookies in Settings.')
  }
  return text
}

export async function fetchFeed(params: {
  source: FeedSource
  search?: string
  nextGid?: string
  useEx?: boolean
  cookieHeader?: string
}): Promise<GalleryFeedResult> {
  const origin = baseOrigin(Boolean(params.useEx))
  let url: string

  if (params.search && params.search.trim().length > 0) {
    const q = encodeURIComponent(params.search.trim())
    url = `${origin}/?f_search=${q}`
  } else if (params.source === 'popular') {
    url = `${origin}/popular`
  } else if (params.source === 'manga') {
    url = `${origin}/manga`
  } else if (params.source === 'doujinshi') {
    url = `${origin}/doujinshi`
  } else if (params.source === 'artistcg') {
    url = `${origin}/artistcg`
  } else {
    url = `${origin}/`
  }

  if (params.nextGid && params.source !== 'popular') {
    url += (url.includes('?') ? '&' : '?') + `next=${encodeURIComponent(params.nextGid)}`
  }

  const html = await fetchHtml(url, params.cookieHeader)
  return parseGalleryListHtml(html)
}

export function parseGalleryListHtml(html: string): GalleryFeedResult {
  const galleries: GallerySummary[] = []
  const seen = new Set<number>()

  // Match gallery card blocks in both extended (gl1e/tr) and thumbnail (gl1t) layouts
  const blocks = html.split(/(?=<div class="gl1t"|<tr[^>]*><td class="gl1c|<tr[^>]*><td class="gl1e)/g)

  for (const block of blocks) {
    const urlMatch = block.match(/https:\/\/e[x-]hentai\.org\/g\/(\d+)\/([0-9a-f]+)\//i)
    if (!urlMatch) continue
    const gid = parseInt(urlMatch[1], 10)
    if (seen.has(gid)) continue
    seen.add(gid)

    const token = urlMatch[2]
    const galleryUrl = urlMatch[0]

    const titleMatch =
      block.match(/class="glink[^"]*"[^>]*>([\s\S]*?)<\/div>/i) ??
      block.match(/class="glink[^"]*"[^>]*>([\s\S]*?)<\/span>/i) ??
      block.match(/title="([^"]+)"[^>]*><img/i)
    const title = titleMatch ? stripTags(titleMatch[1]) : `Gallery #${gid}`

    const imgMatch =
      block.match(/data-src="(https?:\/\/[^"]+)"/i) ??
      block.match(/<img[^>]+src="(https?:\/\/[^"]+)"/i)
    const coverUrl = imgMatch ? decodeEntities(imgMatch[1]) : ''

    const catMatch = block.match(/class="cn[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
    const category = catMatch ? stripTags(catMatch[1]) : 'Misc'

    const pagesMatch = block.match(/(\d+)\s+pages/i)
    const pageCount = pagesMatch ? parseInt(pagesMatch[1], 10) : 0

    const timeMatch = block.match(/id="posted_\d+"[^>]*>([^<]+)</i)
    const publishTime = timeMatch ? decodeEntities(timeMatch[1]) : ''

    const uploaderMatch = block.match(/\/uploader\/[^"]+">([^<]+)<\/a>/i)
    const uploader = uploaderMatch ? decodeEntities(uploaderMatch[1]) : ''

    const ratingMatch = block.match(/class="ir[^"]*"[^>]*style="([^"]+)"/i)
    const rating = ratingMatch ? parseRatingFromStyle(ratingMatch[1]) : 0

    const tags: string[] = []
    let language: string | undefined
    const tagRegex = /class="gt[l]?"[^>]*title="([^"]+)"/gi
    let tm: RegExpExecArray | null
    while ((tm = tagRegex.exec(block)) !== null) {
      const full = decodeEntities(tm[1])
      tags.push(full)
      if (!language && full.startsWith('language:') && !full.includes('translated')) {
        language = full.slice('language:'.length)
      }
    }

    galleries.push({
      gid,
      token,
      url: galleryUrl,
      title,
      category,
      coverUrl,
      uploader,
      publishTime,
      pageCount,
      rating,
      language,
      tags,
    })
  }

  const nextMatch = html.match(/id="unext"[^>]*href="[^"]*[?&]next=([^"&]+)"/i)
  const nextGid = nextMatch ? decodeEntities(nextMatch[1]) : undefined

  return { galleries, nextGid }
}

export async function fetchGalleryDetail(params: {
  gid: number
  token: string
  thumbPage?: number
  useEx?: boolean
  cookieHeader?: string
}): Promise<GalleryDetail> {
  const origin = baseOrigin(Boolean(params.useEx))
  const queryParts = ['inline_set=ts_l']
  if (params.thumbPage && params.thumbPage > 0) {
    queryParts.push(`p=${params.thumbPage}`)
  }
  const url = `${origin}/g/${params.gid}/${params.token}/?${queryParts.join('&')}`
  const html = await fetchHtml(url, params.cookieHeader)
  return parseGalleryDetailHtml(html, params.gid, params.token, `${origin}/g/${params.gid}/${params.token}/`, params.thumbPage ?? 0)
}

export function parseGalleryDetailHtml(
  html: string,
  gid: number,
  token: string,
  url: string,
  thumbPage: number,
): GalleryDetail {
  const gnMatch = html.match(/<h1 id="gn">([\s\S]*?)<\/h1>/i)
  const gjMatch = html.match(/<h1 id="gj">([\s\S]*?)<\/h1>/i)
  const title = gnMatch ? stripTags(gnMatch[1]) : `Gallery #${gid}`
  const japaneseTitle = gjMatch ? stripTags(gjMatch[1]) || undefined : undefined

  const coverMatch =
    html.match(/id="gd1"[\s\S]*?url\(([^)]+)\)/i) ??
    html.match(/id="gd1"[\s\S]*?<img[^>]+src="([^"]+)"/i)
  const coverUrl = coverMatch ? decodeEntities(coverMatch[1].replace(/^['"]|['"]$/g, '')) : ''

  const catMatch = html.match(/id="gdc"[\s\S]*?class="cs[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
  const category = catMatch ? stripTags(catMatch[1]) : 'Misc'

  const uploaderMatch = html.match(/id="gdn"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i)
  const uploader = uploaderMatch ? stripTags(uploaderMatch[1]) : ''

  const publishMatch = html.match(/Posted:<\/td><td class="gdt2">([^<]+)</i)
  const publishTime = publishMatch ? decodeEntities(publishMatch[1]) : ''

  const langMatch = html.match(/Language:<\/td><td class="gdt2">([^<&]+)/i)
  const language = langMatch ? decodeEntities(langMatch[1]) : undefined

  const sizeMatch = html.match(/File Size:<\/td><td class="gdt2">([^<]+)</i)
  const fileSize = sizeMatch ? decodeEntities(sizeMatch[1]) : ''

  const lenMatch = html.match(/Length:<\/td><td class="gdt2">(\d+)\s+pages/i)
  const pageCount = lenMatch ? parseInt(lenMatch[1], 10) : 0

  const favMatch = html.match(/id="favcount">([^<]+)</i)
  const favoritedCount = favMatch ? decodeEntities(favMatch[1]) : '0'

  const ratingMatch =
    html.match(/id="rating_label"[^>]*>[\s\S]*?Average:\s*([0-9.]+)/i) ??
    html.match(/var\s+average_rating\s*=\s*([0-9.]+)/i)
  const rating = ratingMatch ? parseFloat(ratingMatch[1]) : 0

  // Tags by namespace
  const tagsByNamespace: Record<string, string[]> = {}
  const flatTags: string[] = []
  const tagListSection = html.match(/id="taglist"[\s\S]*?<\/table>/i)?.[0] ?? ''
  const rowRegex = /<tr><td class="tc">([^:<]+):<\/td><td>([\s\S]*?)<\/td><\/tr>/gi
  let rm: RegExpExecArray | null
  while ((rm = rowRegex.exec(tagListSection)) !== null) {
    const ns = decodeEntities(rm[1])
    const tagAnchors = rm[2].matchAll(/<a[^>]*>([^<]+)<\/a>/gi)
    const vals: string[] = []
    for (const a of tagAnchors) {
      const val = decodeEntities(a[1])
      vals.push(val)
      flatTags.push(`${ns}:${val}`)
    }
    if (vals.length > 0) {
      tagsByNamespace[ns] = vals
    }
  }

  // Comments
  const comments: GalleryComment[] = []
  const cmtBlocks = html.split(/(?=<div class="c1">)/g)
  for (const cb of cmtBlocks) {
    if (!cb.startsWith('<div class="c1">')) continue
    const idMatch = cb.match(/name="comment_(\d+)"/i) ?? cb.match(/id="comment_(\d+)"/i)
    const authorMatch = cb.match(/class="c3"[\s\S]*?<a[^>]*>([^<]+)<\/a>/i)
    const timeMatch = cb.match(/Posted on ([^<]+) by:/i)
    const scoreMatch = cb.match(/id="comment_score_\d+">([^<]+)</i)
    const isUploader = cb.includes('Uploader Comment')
    const textMatch = cb.match(/class="c6"[^>]*>([\s\S]*?)<\/div>/i)
    if (!textMatch) continue
    comments.push({
      id: idMatch ? idMatch[1] : String(comments.length),
      author: authorMatch ? decodeEntities(authorMatch[1]) : 'Anonymous',
      time: timeMatch ? decodeEntities(timeMatch[1]) : '',
      score: scoreMatch ? decodeEntities(scoreMatch[1]) : isUploader ? 'Uploader' : '0',
      isUploader,
      text: stripTags(textMatch[1]),
    })
  }

  // Page thumbnails from #gdt (supports modern <a> wrapping div/img in both large & normal layouts)
  const thumbnails = parseThumbnailsFromHtml(html)

  return {
    gid,
    token,
    url,
    title,
    japaneseTitle,
    category,
    coverUrl,
    uploader,
    publishTime,
    pageCount,
    rating,
    language,
    fileSize,
    favoritedCount,
    tags: flatTags,
    tagsByNamespace,
    comments,
    thumbnails,
    loadedThumbPages: thumbPage + 1,
  }
}

export function parseThumbnailsFromHtml(html: string): GalleryPageThumb[] {
  const gdtMatch = html.match(/id="gdt"[^>]*>([\s\S]*?)<div class="c"><\/div>\s*<\/div>/i) ??
    html.match(/id="gdt"[^>]*>([\s\S]*?)id="cdiv"/i)
  const section = gdtMatch ? gdtMatch[1] : html

  const thumbs: GalleryPageThumb[] = []
  const seenPages = new Set<number>()
  const anchorRegex = /<a[^>]+href="(https:\/\/e[x-]hentai\.org\/s\/[0-9a-f]+\/\d+-(\d+))"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = anchorRegex.exec(section)) !== null) {
    const pageUrl = decodeEntities(m[1])
    const pageNum = parseInt(m[2], 10)
    if (seenPages.has(pageNum)) continue
    seenPages.add(pageNum)

    const inner = m[3]
    const imgMatch =
      inner.match(/src="(https?:\/\/[^"]+)"/i) ??
      inner.match(/url\((https?:\/\/[^)]+)\)/i)
    const thumbUrl = imgMatch ? decodeEntities(imgMatch[1].replace(/^['"]|['"]$/g, '')) : ''

    const wMatch = inner.match(/width\s*:\s*(\d+)px/i)
    const hMatch = inner.match(/height\s*:\s*(\d+)px/i)
    const offMatch = inner.match(/url\([^)]+\)\s*(-?\d+)px/i)
    const spriteWidth = wMatch ? parseInt(wMatch[1], 10) : undefined
    const spriteHeight = hMatch ? parseInt(hMatch[1], 10) : undefined
    const spriteOffsetX = offMatch ? Math.abs(parseInt(offMatch[1], 10)) : undefined

    thumbs.push({
      index: pageNum - 1,
      pageUrl,
      thumbUrl,
      spriteOffsetX,
      spriteWidth,
      spriteHeight,
    })
  }

  thumbs.sort((a, b) => a.index - b.index)
  return thumbs
}

const resolvedImageUrlCache = new Map<string, string>()

export async function resolveFullImageUrl(pageUrl: string, cookieHeader?: string): Promise<string> {
  const cached = resolvedImageUrlCache.get(pageUrl)
  if (cached) return cached

  const html = await fetchHtml(pageUrl, cookieHeader)
  const match = html.match(/<img[^>]+id="img"[^>]+src="([^"]+)"/i) ??
    html.match(/<img[^>]+src="([^"]+)"[^>]+id="img"/i)
  if (!match) {
    throw new Error('Could not find image URL on page')
  }
  const imageUrl = decodeEntities(match[1])
  resolvedImageUrlCache.set(pageUrl, imageUrl)
  return imageUrl
}
