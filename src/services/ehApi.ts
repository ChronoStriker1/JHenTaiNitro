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
  archiveUrl?: string
  tagsByNamespace: Record<string, string[]>
  comments: GalleryComment[]
  hasMoreComments?: boolean
  thumbnails: GalleryPageThumb[]
  loadedThumbPages: number
}

export interface GalleryHHItem {
  resolutionDesc: string
  resolution?: string
  size: string
  cost: string
}

export interface GalleryArchiveInfo {
  gpCount?: string
  creditCount?: string
  originalCost: string
  originalSize: string
  originalHint: string
  resampleCost: string
  resampleSize: string
  resampleHint: string
  hhItems: GalleryHHItem[]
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

export type FeedSource = 'popular' | 'latest' | 'watched' | 'favorites' | 'manga' | 'doujinshi' | 'artistcg'

export interface SearchFilters {
  includeDoujinshi: boolean
  includeManga: boolean
  includeArtistCG: boolean
  includeGameCG: boolean
  includeWestern: boolean
  includeNonH: boolean
  includeImageSet: boolean
  includeCosplay: boolean
  includeAsianPorn: boolean
  includeMisc: boolean
  languages: string[]
  minimumRating: number
  pageAtLeast: string
  pageAtMost: string
  onlySearchExpunged: boolean
  onlyWithTorrents: boolean
  disableLanguageFilter: boolean
  disableUploaderFilter: boolean
  disableTagFilter: boolean
}

export const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  includeDoujinshi: true,
  includeManga: true,
  includeArtistCG: true,
  includeGameCG: true,
  includeWestern: true,
  includeNonH: true,
  includeImageSet: true,
  includeCosplay: true,
  includeAsianPorn: true,
  includeMisc: true,
  languages: [],
  minimumRating: 1,
  pageAtLeast: '',
  pageAtMost: '',
  onlySearchExpunged: false,
  onlyWithTorrents: false,
  disableLanguageFilter: false,
  disableUploaderFilter: false,
  disableTagFilter: false,
}

export function normalizeFilters(raw?: Partial<SearchFilters> & { language?: string }): SearchFilters {
  const merged: SearchFilters = { ...DEFAULT_SEARCH_FILTERS, ...(raw ?? {}) }
  if (Array.isArray(raw?.languages)) {
    merged.languages = Array.from(new Set(raw.languages.map((l) => String(l).trim()).filter(Boolean)))
  } else if (raw?.language && raw.language.trim()) {
    merged.languages = [raw.language.trim()]
  } else {
    merged.languages = []
  }
  return merged
}

export function computeFCats(f: SearchFilters): number {
  let fCats = 0
  if (!f.includeMisc) fCats += 1
  if (!f.includeDoujinshi) fCats += 2
  if (!f.includeManga) fCats += 4
  if (!f.includeArtistCG) fCats += 8
  if (!f.includeGameCG) fCats += 16
  if (!f.includeImageSet) fCats += 32
  if (!f.includeCosplay) fCats += 64
  if (!f.includeAsianPorn) fCats += 128
  if (!f.includeNonH) fCats += 256
  if (!f.includeWestern) fCats += 512
  return fCats
}

export function countActiveFilters(f: SearchFilters): number {
  let n = 0
  if (computeFCats(f) !== 0) n += 1
  if (Array.isArray(f.languages) && f.languages.length > 0) n += 1
  if (f.minimumRating > 1) n += 1
  if (f.pageAtLeast.trim() || f.pageAtMost.trim()) n += 1
  if (f.onlySearchExpunged) n += 1
  if (f.onlyWithTorrents) n += 1
  if (f.disableLanguageFilter) n += 1
  if (f.disableUploaderFilter) n += 1
  if (f.disableTagFilter) n += 1
  return n
}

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
  filters?: SearchFilters
  nextGid?: string
  useEx?: boolean
  cookieHeader?: string
}): Promise<GalleryFeedResult> {
  const origin = baseOrigin(Boolean(params.useEx))
  const f = normalizeFilters(params.filters)
  const hasFilters = countActiveFilters(f) > 0
  const rawQuery = params.search?.trim() ?? ''
  const fullSearchParts: string[] = []
  if (rawQuery) fullSearchParts.push(rawQuery)
  if (f.languages.length === 1) {
    fullSearchParts.push(`language:"${f.languages[0]}"`)
  } else if (f.languages.length > 1) {
    // E-Hentai / ExHentai OR operator is `~` on each optional tag term
    fullSearchParts.push(f.languages.map((l) => `~language:"${l}"`).join(' '))
  }
  const fullSearch = fullSearchParts.join(' ').trim()

  let basePath: string
  if (params.source === 'favorites') {
    basePath = `${origin}/favorites.php`
  } else if (params.source === 'watched') {
    basePath = `${origin}/watched`
  } else if (fullSearch.length > 0 || hasFilters) {
    // E-Hentai/ExHentai filter params work on `/` (index) and `/watched`
    basePath = `${origin}/`
  } else if (params.source === 'popular') {
    basePath = `${origin}/popular`
  } else if (params.source === 'manga') {
    basePath = `${origin}/manga`
  } else if (params.source === 'doujinshi') {
    basePath = `${origin}/doujinshi`
  } else if (params.source === 'artistcg') {
    basePath = `${origin}/artistcg`
  } else {
    basePath = `${origin}/`
  }

  const queryParams: string[] = []
  if (fullSearch.length > 0) {
    queryParams.push(`f_search=${encodeURIComponent(fullSearch)}`)
  }

  const supportsGalleryFilters =
    params.source !== 'favorites' &&
    (params.source === 'watched' || fullSearch.length > 0 || hasFilters || params.source === 'latest')

  if (supportsGalleryFilters) {
    const fCats = computeFCats(f)
    if (fCats !== 0) queryParams.push(`f_cats=${fCats}`)
    if (f.onlySearchExpunged) queryParams.push('f_sh=on')
    if (f.onlyWithTorrents) queryParams.push('f_sto=on')
    const minP = parseInt(f.pageAtLeast.trim(), 10)
    const maxP = parseInt(f.pageAtMost.trim(), 10)
    if (!Number.isNaN(minP) && minP > 0) queryParams.push(`f_spf=${minP}`)
    if (!Number.isNaN(maxP) && maxP > 0 && (Number.isNaN(minP) || maxP >= minP)) {
      queryParams.push(`f_spt=${maxP}`)
    }
    if (f.minimumRating > 1) queryParams.push(`f_srdd=${f.minimumRating}`)
    if (f.disableLanguageFilter) queryParams.push('f_sfl=on')
    if (f.disableUploaderFilter) queryParams.push('f_sfu=on')
    if (f.disableTagFilter) queryParams.push('f_sft=on')
  }

  if (params.nextGid && (params.source !== 'popular' || hasFilters || fullSearch.length > 0)) {
    queryParams.push(`next=${encodeURIComponent(params.nextGid)}`)
  }

  const url = queryParams.length > 0 ? `${basePath}?${queryParams.join('&')}` : basePath
  const html = await fetchHtml(url, params.cookieHeader)
  return parseGalleryListHtml(html)
}

export function parseGalleryListHtml(html: string): GalleryFeedResult {
  const galleries: GallerySummary[] = []
  const seen = new Set<number>()

  // Support ALL 4 E-Hentai / ExHentai display layouts:
  // Thumbnail (gl1t), Compact (gl1c), Extended (gl1e), and Minimal / Minimal+ (gl1m)
  const blocks = html.split(
    /(?=<div[^>]*class="[^"]*\bgl1t\b|<tr[^>]*>\s*<td[^>]*class="[^"]*\bgl1[cem]\b)/gi,
  )

  for (const block of blocks) {
    const urlMatch = block.match(/https:\/\/e[x-]hentai\.org\/g\/(\d+)\/([0-9a-f]+)\//i)
    if (!urlMatch) continue
    const gid = parseInt(urlMatch[1], 10)
    if (seen.has(gid)) continue
    seen.add(gid)

    const token = urlMatch[2]
    const galleryUrl = urlMatch[0]

    // Match glink anywhere in class list (e.g. class="glink", class="gl4t glname glink", class="glname glink")
    const titleMatch =
      block.match(/class="[^"]*\bglink\b[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span|a)>/i) ??
      block.match(/<img[^>]+title="([^"]+)"/i) ??
      block.match(/title="([^"]+)"[^>]*><img/i) ??
      block.match(/<img[^>]+alt="([^"]+)"/i)
    const parsedTitle = titleMatch ? stripTags(titleMatch[1]).trim() : ''
    const title = parsedTitle.length > 0 ? parsedTitle : `Gallery #${gid}`

    const imgMatch =
      block.match(/data-src="(https?:\/\/[^"]+)"/i) ??
      block.match(/<img[^>]+src="(https?:\/\/[^"]+)"/i)
    const coverUrl = imgMatch ? decodeEntities(imgMatch[1]) : ''

    // Support both .cn (Compact/Extended) and .cs (Thumbnail/Minimal) category badges
    const catMatch = block.match(/class="[^"]*\b(?:cn|cs)\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
    const category = catMatch ? stripTags(catMatch[1]) : 'Misc'

    const pagesMatch = block.match(/(\d+)\s+pages/i)
    const pageCount = pagesMatch ? parseInt(pagesMatch[1], 10) : 0

    const timeMatch = block.match(/id="posted_\d+"[^>]*>([\s\S]*?)<\/div>/i) ??
      block.match(/id="posted_\d+"[^>]*>([^<]+)</i)
    const publishTime = timeMatch ? stripTags(timeMatch[1]) : ''

    const uploaderMatch = block.match(/\/uploader\/[^"]+">([^<]+)<\/a>/i)
    const uploader = uploaderMatch ? decodeEntities(uploaderMatch[1]) : ''

    const ratingMatch = block.match(/class="[^"]*\bir\b[^"]*"[^>]*style="([^"]+)"/i)
    const rating = ratingMatch ? parseRatingFromStyle(ratingMatch[1]) : 0

    const tags: string[] = []
    let language: string | undefined
    const tagRegex = /class="[^"]*\bgt[l]?\b[^"]*"[^>]*title="([^"]+)"/gi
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

  const nextTagMatch =
    html.match(/<a[^>]*\bid="(?:unext|dnext)"[^>]*href="([^"]+)"/i) ??
    html.match(/<a[^>]*href="([^"]+)"[^>]*\bid="(?:unext|dnext)"/i)
  const nextHref = nextTagMatch ? decodeEntities(nextTagMatch[1]) : undefined
  const nextGid = nextHref?.match(/[?&]next=([^&]+)/i)?.[1]

  return { galleries, nextGid }
}

export async function fetchGalleryDetail(params: {
  gid: number
  token: string
  thumbPage?: number
  showAllComments?: boolean
  useEx?: boolean
  redirectToEhOnFallback?: boolean
  cookieHeader?: string
}): Promise<GalleryDetail> {
  const queryParts = ['inline_set=ts_l']
  if (params.thumbPage && params.thumbPage > 0) {
    queryParts.push(`p=${params.thumbPage}`)
  }
  if (params.showAllComments) {
    queryParts.push('hc=1')
  }
  const makeUrl = (useEx: boolean) =>
    `${baseOrigin(useEx)}/g/${params.gid}/${params.token}/?${queryParts.join('&')}`

  try {
    const useEx = Boolean(params.useEx)
    const html = await fetchHtml(makeUrl(useEx), params.cookieHeader)
    return parseGalleryDetailHtml(
      html,
      params.gid,
      params.token,
      `${baseOrigin(useEx)}/g/${params.gid}/${params.token}/`,
      params.thumbPage ?? 0,
    )
  } catch (err) {
    if (params.useEx && params.redirectToEhOnFallback) {
      const html = await fetchHtml(makeUrl(false), params.cookieHeader)
      return parseGalleryDetailHtml(
        html,
        params.gid,
        params.token,
        `${baseOrigin(false)}/g/${params.gid}/${params.token}/`,
        params.thumbPage ?? 0,
      )
    }
    throw err
  }
}

export function parseGalleryDetailHtml(
  html: string,
  gid: number,
  token: string,
  url: string,
  thumbPage: number,
): GalleryDetail {
  const gnMatch = html.match(/<h1[^>]*id="gn"[^>]*>([\s\S]*?)<\/h1>/i)
  const gjMatch = html.match(/<h1[^>]*id="gj"[^>]*>([\s\S]*?)<\/h1>/i)
  const docTitleMatch = html.match(/<title>([\s\S]*?)<\/title>/i)
  const cleanedDocTitle = docTitleMatch
    ? stripTags(docTitleMatch[1]).replace(/\s*-\s*(?:E-Hentai Galleries|ExHentai\.org)\s*$/i, '').trim()
    : ''
  const gnTitle = gnMatch ? stripTags(gnMatch[1]).trim() : ''
  const japaneseTitle = gjMatch ? stripTags(gjMatch[1]).trim() || undefined : undefined
  const title = gnTitle || japaneseTitle || cleanedDocTitle || `Gallery #${gid}`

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

  const archiveMatch = html.match(/(https:\/\/e[x-]hentai\.org\/archiver\.php\?[^'"\s)]+)/i)
  const archiveUrl = archiveMatch ? decodeEntities(archiveMatch[1]) : undefined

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
    const formattedText = decodeEntities(
      textMatch[1]
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, ''),
    )
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()

    comments.push({
      id: idMatch ? idMatch[1] : String(comments.length),
      author: authorMatch ? decodeEntities(authorMatch[1]) : 'Anonymous',
      time: timeMatch ? decodeEntities(timeMatch[1]) : '',
      score: scoreMatch ? decodeEntities(scoreMatch[1]) : isUploader ? 'Uploader' : '0',
      isUploader,
      text: formattedText,
    })
  }

  const hasMoreComments = /[?&]hc=1\b/i.test(html)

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
    archiveUrl,
    tags: flatTags,
    tagsByNamespace,
    comments,
    hasMoreComments,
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

async function postFormHtml(
  url: string,
  form: Record<string, string>,
  cookieHeader?: string,
): Promise<string> {
  const headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Content-Type': 'application/x-www-form-urlencoded',
  }
  const baseCookies = 'nw=1; sl=dm_2'
  headers['Cookie'] = cookieHeader ? `${baseCookies}; ${cookieHeader}` : baseCookies
  const body = Object.entries(form)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&')

  const res = await fetch(url, { method: 'POST', headers, body })
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`)
  }
  return res.text()
}

export async function fetchArchiveInfo(
  archiveUrl: string,
  cookieHeader?: string,
): Promise<GalleryArchiveInfo> {
  const html = await fetchHtml(archiveUrl, cookieHeader)

  const gpMatch = html.match(/([\d,]+)\s*GP/i)
  const creditMatch = html.match(/([\d,]+)\s*Credits/i)

  // Parse Original & Resample archive blocks
  const forms = Array.from(html.matchAll(/<form[^>]*method="post"[^>]*>([\s\S]*?)<\/form>/gi))
  let originalCost = 'N/A'
  let originalSize = 'N/A'
  let originalHint = 'Download Original Archive'
  let resampleCost = 'N/A'
  let resampleSize = 'N/A'
  let resampleHint = 'Download Resample Archive'

  // E-Hentai archiver.php renders two side-by-side <div> blocks before the H@H table
  const orgBlock = html.match(/Original Archive[\s\S]*?<\/form>/i)?.[0] ?? forms[0]?.[0] ?? ''
  const resBlock = html.match(/Resample Archive[\s\S]*?<\/form>/i)?.[0] ?? forms[1]?.[0] ?? ''

  const parseBlock = (blk: string) => {
    const strongs = Array.from(blk.matchAll(/<strong>([\s\S]*?)<\/strong>/gi)).map((m) =>
      stripTags(m[1]).trim(),
    )
    const valMatch = blk.match(/name="dlcheck"[^>]*value="([^"]+)"/i) ??
      blk.match(/value="([^"]+)"[^>]*name="dlcheck"/i)
    return {
      cost: strongs[0] ?? 'N/A',
      size: strongs[1] ?? 'N/A',
      hint: valMatch ? decodeEntities(valMatch[1]) : '',
    }
  }

  if (orgBlock) {
    const o = parseBlock(orgBlock)
    originalCost = o.cost
    originalSize = o.size
    if (o.hint) originalHint = o.hint
  }
  if (resBlock) {
    const r = parseBlock(resBlock)
    resampleCost = r.cost
    resampleSize = r.size
    if (r.hint) resampleHint = r.hint
  }

  // Parse H@H download options table
  const hhItems: GalleryHHItem[] = []
  const tdRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi
  let tm: RegExpExecArray | null
  while ((tm = tdRegex.exec(html)) !== null) {
    const td = tm[1]
    if (!td.includes('hathdl(') && !/Original|780x|980x|1280x|1600x|2400x/i.test(td)) continue
    const ps = Array.from(td.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)).map((m) => stripTags(m[1]).trim())
    const resMatch = td.match(/hathdl\(['"](\w+)['"]\)/i)
    if (ps.length >= 3) {
      hhItems.push({
        resolutionDesc: ps[0] || (resMatch ? resMatch[1] : 'Unknown'),
        resolution: resMatch ? resMatch[1] : undefined,
        size: ps[1] || 'N/A',
        cost: ps[2] || 'N/A',
      })
    }
  }

  return {
    gpCount: gpMatch ? gpMatch[1] : undefined,
    creditCount: creditMatch ? creditMatch[1] : undefined,
    originalCost,
    originalSize,
    originalHint,
    resampleCost,
    resampleSize,
    resampleHint,
    hhItems,
  }
}

export async function requestHHDownload(
  archiveUrl: string,
  resolution: string,
  cookieHeader?: string,
): Promise<string> {
  const html = await postFormHtml(archiveUrl, { hathdl_xres: resolution }, cookieHeader)
  const msgMatch = html.match(/id="db"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i)
  if (msgMatch) {
    return stripTags(msgMatch[1])
  }
  const fallback = stripTags(html).slice(0, 220)
  return fallback || 'H@H download request submitted.'
}

export async function requestUnlockArchive(
  archiveUrl: string,
  isOriginal: boolean,
  cookieHeader?: string,
): Promise<{ downloadUrl?: string; message: string }> {
  const html = await postFormHtml(
    archiveUrl,
    {
      dltype: isOriginal ? 'org' : 'res',
      dlcheck: isOriginal ? 'Download Original Archive' : 'Download Resample Archive',
    },
    cookieHeader,
  )

  const linkMatch =
    html.match(/id="continue"[\s\S]*?href="([^"]+)"/i) ??
    html.match(/href="(https?:\/\/[^"]+\/archive\/[^"]+)"/i)
  const msgMatch = html.match(/id="db"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i)
  const message = msgMatch ? stripTags(msgMatch[1]) : 'Archive response received.'

  if (linkMatch) {
    const rawUrl = decodeEntities(linkMatch[1])
    const downloadUrl = rawUrl.includes('?start=1') ? rawUrl : `${rawUrl}?start=1`
    return { downloadUrl, message }
  }
  return { message }
}
