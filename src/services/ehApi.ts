import { canSendCookiesToUrl, getCookieHeaderForUrl, setAllowedCustomOrigin } from './cookiePolicy'
import { fetchScopedHttp } from './duo'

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

export interface GalleryVersionLink {
  title: string
  url: string
  gid: number
  token: string
  posted: string
}

export interface GalleryTorrent {
  hash: string
  name: string
  size: string
  seeds: number
  peers: number
  downloads: number
  uploader: string
  posted: string
  torrentUrl: string
  magnetUrl: string
}

export interface MyTagEntry {
  tag: string
  watched: boolean
  hidden: boolean
  weight: number
  color?: string
}

export interface GalleryDetail extends GallerySummary {
  japaneseTitle?: string
  fileSize: string
  favoritedCount: string
  archiveUrl?: string
  apiUid?: number
  apiKey?: string
  torrentCount?: number
  parentUrl?: string
  newerVersions?: GalleryVersionLink[]
  favoriteCategory?: number
  favoriteName?: string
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

export type FeedSource =
  | 'popular'
  | 'latest'
  | 'ranklist'
  | 'watched'
  | 'favorites'
  | 'manga'
  | 'doujinshi'
  | 'artistcg'

export type RanklistType = 'all' | 'year' | 'month' | 'yesterday'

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
    .replace(/&(amp|lt|gt|quot|#0?39|#x([0-9a-fA-F]+)|#(\d+));/g, (match, name, hex, dec) => {
      if (name === 'amp') return '&'
      if (name === 'lt') return '<'
      if (name === 'gt') return '>'
      if (name === 'quot') return '"'
      if (name === '#039' || name === '#39') return "'"
      const code = hex ? parseInt(hex, 16) : parseInt(dec, 10)
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match
      return String.fromCodePoint(code)
    })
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

let customOriginOverride = ''

export function setCustomOrigin(origin: string) {
  const cleaned = origin.trim().replace(/\/+$/, '')
  customOriginOverride = cleaned
  setAllowedCustomOrigin(cleaned)
}

function baseOrigin(useEx: boolean): string {
  if (customOriginOverride && /^https?:\/\//i.test(customOriginOverride)) {
    return customOriginOverride
  }
  return useEx ? 'https://exhentai.org' : 'https://e-hentai.org'
}

function isAllowedSiteUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    const host = parsed.hostname.toLowerCase()
    if (parsed.protocol === 'https:' && (host === 'e-hentai.org' || host === 'exhentai.org')) {
      return true
    }
    if (customOriginOverride && /^https?:\/\//i.test(customOriginOverride)) {
      const custom = new URL(customOriginOverride)
      if (parsed.origin === custom.origin) {
        return true
      }
    }
  } catch {
    return false
  }
  return false
}

function rewriteSiteUrl(rawUrl: string): string {
  if (!customOriginOverride || !/^https?:\/\//i.test(customOriginOverride)) {
    return rawUrl
  }
  try {
    const parsed = new URL(rawUrl)
    const host = parsed.hostname.toLowerCase()
    if (host === 'e-hentai.org' || host === 'exhentai.org') {
      const custom = new URL(customOriginOverride)
      return `${custom.origin}${parsed.pathname}${parsed.search}${parsed.hash}`
    }
  } catch {
    return rawUrl
  }
  return rawUrl
}

export class ImageLimitError extends Error {
  constructor(message = 'E-Hentai image viewing limit reached (509.gif).') {
    super(message)
    this.name = 'ImageLimitError'
  }
}

export function isImageLimitUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    return /\/509s?\.gif$/i.test(parsed.pathname)
  } catch {
    return /\/509s?\.gif(?:$|[?#])/i.test(rawUrl)
  }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0
    const triple = (a << 16) | (b << 8) | c
    out += chars[(triple >> 18) & 0x3f]
    out += chars[(triple >> 12) & 0x3f]
    out += i + 1 < bytes.length ? chars[(triple >> 6) & 0x3f] : '='
    out += i + 2 < bytes.length ? chars[triple & 0x3f] : '='
  }
  return out
}

function decodeUtf8Buffer(buffer: ArrayBuffer): string {
  return new TextDecoder().decode(new Uint8Array(buffer))
}

function utf8ToBase64(text: string): string {
  return uint8ArrayToBase64(new TextEncoder().encode(text))
}

async function fetchHtml(url: string, cookieHeader?: string): Promise<string> {
  const accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
  let text: string
  if (canSendCookiesToUrl(url, customOriginOverride)) {
    const baseCookies = 'nw=1; sl=dm_2'
    const scopedCookie = getCookieHeaderForUrl(url, cookieHeader, customOriginOverride)
    const fullCookie = scopedCookie ? `${baseCookies}; ${scopedCookie}` : baseCookies
    const res = await fetchScopedHttp({
      url,
      method: 'GET',
      accept,
      cookieHeader: fullCookie,
      allowedOrigin: customOriginOverride,
    })
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Request failed (${res.status})`)
    }
    text = decodeUtf8Buffer(res.body)
  } else {
    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      Accept: accept,
    }
    const res = await fetch(url, { headers })
    if (!res.ok) {
      throw new Error(`Request failed (${res.status})`)
    }
    text = await res.text()
  }
  if (text.length < 200 && url.includes('exhentai.org')) {
    throw new Error('ExHentai returned empty response. Check your cookies in Settings.')
  }
  return text
}

const RANKLIST_TL: Record<RanklistType, number> = {
  all: 11,
  year: 12,
  month: 13,
  yesterday: 15,
}

export async function fetchFeed(params: {
  source: FeedSource
  search?: string
  filters?: SearchFilters
  nextGid?: string
  ranklistType?: RanklistType
  favcat?: number
  jumpDate?: string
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

  // Ranklist uses e-hentai.org/toplist.php?tl=...&p=...
  if (params.source === 'ranklist' && fullSearch.length === 0 && !hasFilters) {
    const tl = RANKLIST_TL[params.ranklistType ?? 'yesterday']
    const pageNum = params.nextGid ? Math.max(0, parseInt(params.nextGid, 10) || 0) : 0
    const url = `${baseOrigin(false)}/toplist.php?tl=${tl}${pageNum > 0 ? `&p=${pageNum}` : ''}`
    const html = await fetchHtml(url, params.cookieHeader)
    const parsed = parseGalleryListHtml(html)
    const hasNextPage = html.includes(`toplist.php?tl=${tl}&amp;p=${pageNum + 1}`) || pageNum < 199
    return {
      galleries: parsed.galleries,
      nextGid: parsed.galleries.length > 0 && hasNextPage ? String(pageNum + 1) : undefined,
    }
  }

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
  if (params.source === 'favorites' && typeof params.favcat === 'number' && params.favcat >= 0 && params.favcat <= 9) {
    queryParams.push(`favcat=${params.favcat}`)
  }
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

  if (params.jumpDate && !params.nextGid && params.source !== 'popular') {
    queryParams.push(`jump=${encodeURIComponent(params.jumpDate)}`)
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

  // Support ALL 4 E-Hentai / ExHentai display layouts + Ranklist (toplist.php):
  // Thumbnail (gl1t), Compact (gl1c), Extended (gl1e), and Minimal / Minimal+ (gl1m)
  const blocks = html.split(
    /(?=<div[^>]*class="[^"]*\bgl1t\b|<td[^>]*class="[^"]*\bgl1[cem]\b)/gi,
  )

  for (const block of blocks) {
    const urlMatch = block.match(/(https?:\/\/[^"'\s<>]+\/g\/(\d+)\/([0-9a-f]+)\/)/i)
    if (!urlMatch) continue
    const rawGalleryUrl = urlMatch[1]
    if (!isAllowedSiteUrl(rawGalleryUrl)) continue
    const galleryUrl = rewriteSiteUrl(rawGalleryUrl)
    const gid = parseInt(urlMatch[2], 10)
    if (seen.has(gid)) continue
    seen.add(gid)

    const token = urlMatch[3]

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

  const archiveMatch = html.match(/(https?:\/\/[^"'\s)<>]+\/archiver\.php\?[^'"\s)<>]+)/i)
  const rawArchiveUrl = archiveMatch ? decodeEntities(archiveMatch[1]) : undefined
  const archiveUrl =
    rawArchiveUrl && isAllowedSiteUrl(rawArchiveUrl) ? rewriteSiteUrl(rawArchiveUrl) : undefined

  const apiUidMatch = html.match(/var\s+apiuid\s*=\s*(\d+)/i)
  const apiKeyMatch = html.match(/var\s+apikey\s*=\s*["']([^"']+)["']/i)
  const apiUid = apiUidMatch ? parseInt(apiUidMatch[1], 10) : undefined
  const apiKey = apiKeyMatch ? apiKeyMatch[1] : undefined

  const torrentCountMatch = html.match(/Torrent Download\s*\((\d+)\)/i)
  const torrentCount = torrentCountMatch ? parseInt(torrentCountMatch[1], 10) : 0

  const parentMatch = html.match(/Parent:<\/td><td class="gdt2"><a[^>]+href="([^"]+)"/i)
  const rawParentUrl = parentMatch ? decodeEntities(parentMatch[1]) : undefined
  const parentUrl =
    rawParentUrl && isAllowedSiteUrl(rawParentUrl) ? rewriteSiteUrl(rawParentUrl) : rawParentUrl

  const newerVersions: GalleryVersionLink[] = []
  const gndMatch = html.match(/id="gnd"[^>]*>([\s\S]*?)<\/div>/i)
  if (gndMatch) {
    const nvRegex = /<a[^>]+href="(https?:\/\/[^"\s<>]+\/g\/(\d+)\/([0-9a-f]+)\/?)"[^>]*>([\s\S]*?)<\/a>(?:,\s*added\s*([^<]+))?/gi
    let nm: RegExpExecArray | null
    while ((nm = nvRegex.exec(gndMatch[1])) !== null) {
      const nvUrl = decodeEntities(nm[1])
      if (!isAllowedSiteUrl(nvUrl)) continue
      newerVersions.push({
        url: rewriteSiteUrl(nvUrl),
        gid: parseInt(nm[2], 10),
        token: nm[3],
        title: stripTags(nm[4]).trim(),
        posted: nm[5] ? stripTags(nm[5]).trim() : '',
      })
    }
  }

  let favoriteCategory: number | undefined
  let favoriteName: string | undefined
  const favLinkMatch = html.match(/id="favoritelink"[^>]*>([\s\S]*?)<\/a>/i)
  const favStyleMatch = html.match(/id="fav"[^>]*>[\s\S]*?background-position\s*:\s*0px\s+(-?\d+)px/i)
  if (favStyleMatch) {
    const py = Math.abs(parseInt(favStyleMatch[1], 10))
    const idx = Math.floor((py - 2) / 19)
    if (idx >= 0 && idx <= 9) favoriteCategory = idx
  }
  if (favLinkMatch) {
    const label = stripTags(favLinkMatch[1]).trim()
    if (label && !/Add to Favorites/i.test(label)) {
      favoriteName = label
    }
  }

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
    apiUid,
    apiKey,
    torrentCount,
    parentUrl,
    newerVersions,
    favoriteCategory,
    favoriteName,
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
  const anchorRegex = /<a[^>]+href="(https?:\/\/[^"\s]+\/s\/[0-9a-f]+\/\d+-(\d+))"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = anchorRegex.exec(section)) !== null) {
    const rawPageUrl = decodeEntities(m[1])
    if (!isAllowedSiteUrl(rawPageUrl)) continue
    const pageUrl = rewriteSiteUrl(rawPageUrl)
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

export async function resolveFullImageUrl(
  pageUrl: string,
  cookieHeader?: string,
  opts?: { loadOriginal?: boolean; forceReload?: boolean },
): Promise<string> {
  const targetPageUrl = rewriteSiteUrl(pageUrl)
  const cacheKey = opts?.loadOriginal ? `orig:${targetPageUrl}` : targetPageUrl
  if (!opts?.forceReload) {
    const cached = resolvedImageUrlCache.get(cacheKey)
    if (cached) return cached
  }

  const html = await fetchHtml(targetPageUrl, cookieHeader)
  if (opts?.loadOriginal) {
    const origMatch = html.match(/<a[^>]+href="(https?:\/\/[^"]+fullimg[^"]+)"/i)
    if (origMatch) {
      const origUrl = rewriteSiteUrl(decodeEntities(origMatch[1]))
      if (isImageLimitUrl(origUrl)) {
        throw new ImageLimitError()
      }
      resolvedImageUrlCache.set(cacheKey, origUrl)
      return origUrl
    }
  }
  const match =
    html.match(/<img[^>]+id="img"[^>]+src="([^"]+)"/i) ??
    html.match(/<img[^>]+src="([^"]+)"[^>]+id="img"/i)
  if (!match) {
    throw new Error('Could not find image URL on page')
  }
  const imageUrl = decodeEntities(match[1])
  if (isImageLimitUrl(imageUrl)) {
    throw new ImageLimitError()
  }
  resolvedImageUrlCache.set(cacheKey, imageUrl)
  return imageUrl
}

async function postFormHtml(
  url: string,
  form: Record<string, string>,
  cookieHeader?: string,
): Promise<string> {
  const accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
  const contentType = 'application/x-www-form-urlencoded'
  const body = Object.entries(form)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&')

  if (canSendCookiesToUrl(url, customOriginOverride)) {
    const baseCookies = 'nw=1; sl=dm_2'
    const scopedCookie = getCookieHeaderForUrl(url, cookieHeader, customOriginOverride)
    const fullCookie = scopedCookie ? `${baseCookies}; ${scopedCookie}` : baseCookies
    const res = await fetchScopedHttp({
      url,
      method: 'POST',
      contentType,
      accept,
      bodyBase64: utf8ToBase64(body),
      cookieHeader: fullCookie,
      allowedOrigin: customOriginOverride,
    })
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Request failed (${res.status})`)
    }
    return decodeUtf8Buffer(res.body)
  }

  const headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    Accept: accept,
    'Content-Type': contentType,
  }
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

async function postJsonApi(
  useEx: boolean,
  payload: Record<string, unknown>,
  cookieHeader?: string,
): Promise<any> {
  const origin = baseOrigin(useEx)
  const apiUrl = `${origin}/api.php`
  const bodyText = JSON.stringify(payload)

  if (canSendCookiesToUrl(apiUrl, customOriginOverride)) {
    const baseCookies = 'nw=1; sl=dm_2'
    const scopedCookie = getCookieHeaderForUrl(apiUrl, cookieHeader, customOriginOverride)
    const fullCookie = scopedCookie ? `${baseCookies}; ${scopedCookie}` : baseCookies
    const res = await fetchScopedHttp({
      url: apiUrl,
      method: 'POST',
      contentType: 'application/json',
      accept: 'application/json',
      bodyBase64: utf8ToBase64(bodyText),
      cookieHeader: fullCookie,
      allowedOrigin: customOriginOverride,
    })
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`API request failed (${res.status})`)
    }
    return JSON.parse(decodeUtf8Buffer(res.body))
  }

  const headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  const res = await fetch(apiUrl, {
    method: 'POST',
    headers,
    body: bodyText,
  })
  if (!res.ok) {
    throw new Error(`API request failed (${res.status})`)
  }
  return res.json()
}

export async function fetchFavoriteCategories(
  useEx: boolean,
  cookieHeader?: string,
): Promise<string[]> {
  const origin = baseOrigin(useEx)
  const html = await fetchHtml(`${origin}/favorites.php`, cookieHeader)
  const names: string[] = Array.from({ length: 10 }, (_, i) => `Favorites ${i}`)
  const fpRegex = /class="fp"[^>]*onclick="[^"]*favcat=(\d)[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi
  let m: RegExpExecArray | null
  while ((m = fpRegex.exec(html)) !== null) {
    const idx = parseInt(m[1], 10)
    const divs = Array.from(m[2].matchAll(/<div[^>]*>([\s\S]*?)<\/div>/gi)).map((d) => stripTags(d[1]).trim())
    const label = divs[divs.length - 1]
    if (idx >= 0 && idx <= 9 && label) {
      names[idx] = label
    }
  }
  // Fallback pattern from favorite popup or sidebar
  const optRegex = /<div class="fp"[^>]*>[\s\S]*?<div[^>]*>\d+<\/div>[\s\S]*?<div[^>]*>([^<]+)<\/div>/gi
  let i = 0
  while ((m = optRegex.exec(html)) !== null && i < 10) {
    const label = decodeEntities(m[1]).trim()
    if (label && names[i] === `Favorites ${i}`) {
      names[i] = label
    }
    i++
  }
  return names
}

export async function saveEHFavorite(params: {
  gid: number
  token: string
  favcat: number | 'remove'
  note?: string
  useEx: boolean
  cookieHeader?: string
}): Promise<void> {
  const origin = baseOrigin(params.useEx)
  const url = `${origin}/gallerypopups.php?gid=${params.gid}&t=${params.token}&act=addfav`
  const form: Record<string, string> = {
    favcat: params.favcat === 'remove' ? 'favdel' : String(params.favcat),
    favnote: params.note ?? '',
    apply: 'Apply Changes',
    update: '1',
  }
  await postFormHtml(url, form, params.cookieHeader)
}

export async function rateGallery(params: {
  gid: number
  token: string
  apiUid: number
  apiKey: string
  stars: number
  useEx: boolean
  cookieHeader?: string
}): Promise<{ average?: number }> {
  const data = await postJsonApi(
    params.useEx,
    {
      method: 'rategallery',
      apiuid: params.apiUid,
      apikey: params.apiKey,
      gid: params.gid,
      token: params.token,
      rating: Math.max(1, Math.min(10, Math.round(params.stars * 2))),
    },
    params.cookieHeader,
  )
  if (data?.error) throw new Error(String(data.error))
  return { average: typeof data?.rating_avg === 'number' ? data.rating_avg : undefined }
}

export async function postGalleryComment(params: {
  galleryUrl: string
  text: string
  cookieHeader?: string
}): Promise<string> {
  const trimmed = params.text.trim()
  if (trimmed.length < 10) {
    throw new Error('E-Hentai requires comments to be at least 10 characters long.')
  }
  const html = await postFormHtml(
    params.galleryUrl,
    {
      commenttext_new: trimmed,
      postcomment: 'Post Comment',
    },
    params.cookieHeader,
  )
  const errMatch = html.match(/<p class="br"[^>]*>([\s\S]*?)<\/p>/i)
  if (errMatch) {
    throw new Error(stripTags(errMatch[1]))
  }
  return 'Comment posted.'
}

export async function voteGalleryComment(params: {
  gid: number
  token: string
  apiUid: number
  apiKey: string
  commentId: string
  vote: 1 | -1
  useEx: boolean
  cookieHeader?: string
}): Promise<{ score?: number }> {
  const data = await postJsonApi(
    params.useEx,
    {
      method: 'votecomment',
      apiuid: params.apiUid,
      apikey: params.apiKey,
      gid: params.gid,
      token: params.token,
      comment_id: parseInt(params.commentId, 10),
      comment_vote: params.vote,
    },
    params.cookieHeader,
  )
  if (data?.error) throw new Error(String(data.error))
  return { score: typeof data?.comment_score === 'number' ? data.comment_score : undefined }
}

export async function voteGalleryTag(params: {
  gid: number
  token: string
  apiUid: number
  apiKey: string
  tags: string
  vote: 1 | -1
  useEx: boolean
  cookieHeader?: string
}): Promise<void> {
  const data = await postJsonApi(
    params.useEx,
    {
      method: 'taggallery',
      apiuid: params.apiUid,
      apikey: params.apiKey,
      gid: params.gid,
      token: params.token,
      tags: params.tags,
      vote: params.vote,
    },
    params.cookieHeader,
  )
  if (data?.error) throw new Error(String(data.error))
}

export async function fetchGalleryTorrents(params: {
  gid: number
  token: string
  useEx: boolean
  cookieHeader?: string
}): Promise<GalleryTorrent[]> {
  const origin = baseOrigin(params.useEx)
  const html = await fetchHtml(
    `${origin}/gallerytorrents.php?gid=${params.gid}&t=${params.token}`,
    params.cookieHeader,
  )
  const torrents: GalleryTorrent[] = []
  const formRegex = /<form[^>]*>([\s\S]*?)<\/form>/gi
  let fm: RegExpExecArray | null
  while ((fm = formRegex.exec(html)) !== null) {
    const blk = fm[1]
    const linkMatch = blk.match(/href="(https?:\/\/[^"]+\/([0-9a-f]{40})\.torrent[^"]*)"[^>]*>([\s\S]*?)<\/a>/i)
    if (!linkMatch) continue
    const torrentUrl = decodeEntities(linkMatch[1])
    const hash = linkMatch[2].toLowerCase()
    const name = stripTags(linkMatch[3]).trim()
    const posted = blk.match(/Posted:<\/span>\s*([^<]+)/i)?.[1]?.trim() ?? ''
    const size = blk.match(/Size:<\/span>\s*([^<]+)/i)?.[1]?.trim() ?? ''
    const seeds = parseInt(blk.match(/Seeds:<\/span>\s*(\d+)/i)?.[1] ?? '0', 10)
    const peers = parseInt(blk.match(/Peers:<\/span>\s*(\d+)/i)?.[1] ?? '0', 10)
    const downloads = parseInt(blk.match(/Downloads:<\/span>\s*(\d+)/i)?.[1] ?? '0', 10)
    const uploader = blk.match(/Uploader:<\/span>\s*([^<]+)/i)?.[1]?.trim() ?? ''
    const magnetUrl = `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(name)}`
    torrents.push({
      hash,
      name,
      size,
      seeds,
      peers,
      downloads,
      uploader,
      posted,
      torrentUrl,
      magnetUrl,
    })
  }
  return torrents
}

export async function fetchMyTags(
  useEx: boolean,
  cookieHeader?: string,
): Promise<MyTagEntry[]> {
  const origin = baseOrigin(useEx)
  const html = await fetchHtml(`${origin}/mytags`, cookieHeader)
  const entries: MyTagEntry[] = []
  const blockRegex = /<div[^>]*id="usertag_\d+"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi
  let bm: RegExpExecArray | null
  while ((bm = blockRegex.exec(html)) !== null) {
    const blk = bm[1]
    const tagMatch = blk.match(/title="([^"]+)"/i)
    if (!tagMatch) continue
    const tag = decodeEntities(tagMatch[1])
    const watched = /id="tagwatch_\d+"[^>]*checked/i.test(blk)
    const hidden = /id="taghide_\d+"[^>]*checked/i.test(blk)
    const weightMatch = blk.match(/id="tagweight_\d+"[^>]*value="(-?\d+)"/i)
    const colorMatch = blk.match(/id="tagcolor_\d+"[^>]*value="(#[0-9a-fA-F]{6})"/i)
    entries.push({
      tag,
      watched,
      hidden,
      weight: weightMatch ? parseInt(weightMatch[1], 10) : 10,
      color: colorMatch ? colorMatch[1] : undefined,
    })
  }
  // Fallback simple match if layout differs
  if (entries.length === 0) {
    const altRegex = /class="gt"[^>]*title="([^"]+)"/gi
    const seen = new Set<string>()
    let am: RegExpExecArray | null
    while ((am = altRegex.exec(html)) !== null) {
      const tag = decodeEntities(am[1])
      if (seen.has(tag)) continue
      seen.add(tag)
      entries.push({ tag, watched: true, hidden: false, weight: 10 })
    }
  }
  return entries
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '')
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const lookup = new Uint8Array(256)
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i
  let padding = 0
  if (clean.endsWith('==')) padding = 2
  else if (clean.endsWith('=')) padding = 1
  const outLen = Math.floor((clean.length * 3) / 4) - padding
  const bytes = new Uint8Array(outLen)
  let p = 0
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup[clean.charCodeAt(i)]
    const b = lookup[clean.charCodeAt(i + 1)]
    const c = lookup[clean.charCodeAt(i + 2)]
    const d = lookup[clean.charCodeAt(i + 3)]
    const triple = (a << 18) | (b << 12) | (c << 6) | d
    if (p < outLen) bytes[p++] = (triple >> 16) & 0xff
    if (p < outLen) bytes[p++] = (triple >> 8) & 0xff
    if (p < outLen) bytes[p++] = triple & 0xff
  }
  return bytes
}

export async function searchByImageBase64(params: {
  base64Jpeg: string
  similar?: boolean
  coversOnly?: boolean
  expunged?: boolean
  useEx: boolean
  cookieHeader?: string
}): Promise<GalleryFeedResult> {
  const boundary = `----JHenTaiNitro${Date.now()}`
  const imgBytes = base64ToUint8Array(params.base64Jpeg)
  const enc = (s: string) => {
    const out = new Uint8Array(s.length)
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff
    return out
  }

  const parts: Uint8Array[] = []
  parts.push(
    enc(
      `--${boundary}\r\nContent-Disposition: form-data; name="sfile"; filename="query.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
    ),
  )
  parts.push(imgBytes)
  parts.push(enc('\r\n'))

  const fields: Record<string, string> = { f_sfile: 'File Search' }
  if (params.similar !== false) fields.fs_similar = 'on'
  if (params.coversOnly) fields.fs_covers = 'on'
  if (params.expunged) fields.fs_exp = 'on'

  for (const [k, v] of Object.entries(fields)) {
    parts.push(
      enc(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`),
    )
  }
  parts.push(enc(`--${boundary}--\r\n`))

  const totalLen = parts.reduce((acc, p) => acc + p.length, 0)
  const body = new Uint8Array(totalLen)
  let offset = 0
  for (const p of parts) {
    body.set(p, offset)
    offset += p.length
  }

  const endpoint =
    customOriginOverride && /^https?:\/\//i.test(customOriginOverride)
      ? `${customOriginOverride}/upld/image_lookup.php`
      : params.useEx
        ? 'https://exhentai.org/upld/image_lookup.php'
        : 'https://upld.e-hentai.org/image_lookup.php'
  const contentType = `multipart/form-data; boundary=${boundary}`

  if (canSendCookiesToUrl(endpoint, customOriginOverride)) {
    const baseCookies = 'nw=1; sl=dm_2'
    const scopedCookie = getCookieHeaderForUrl(endpoint, params.cookieHeader, customOriginOverride)
    const fullCookie = scopedCookie ? `${baseCookies}; ${scopedCookie}` : baseCookies
    const res = await fetchScopedHttp({
      url: endpoint,
      method: 'POST',
      contentType,
      bodyBase64: uint8ArrayToBase64(body),
      cookieHeader: fullCookie,
      allowedOrigin: customOriginOverride,
    })
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Image search failed (${res.status})`)
    }
    return parseGalleryListHtml(decodeUtf8Buffer(res.body))
  }

  const headers: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    'Content-Type': contentType,
  }
  const res = await fetch(endpoint, { method: 'POST', headers, body })
  if (!res.ok) {
    throw new Error(`Image search failed (${res.status})`)
  }
  const html = await res.text()
  return parseGalleryListHtml(html)
}

const POPULAR_TAG_SUGGESTIONS: string[] = [
  'language:english',
  'language:japanese',
  'language:translated',
  'language:chinese',
  'language:korean',
  'parody:original',
  'parody:touhou project',
  'parody:blue archive',
  'parody:fate grand order',
  'parody:genshin impact',
  'parody:azur lane',
  'parody:kantai collection',
  'parody:honkai star rail',
  'parody:pokemon',
  'parody:naruto',
  'parody:one piece',
  'female:sole female',
  'female:big breasts',
  'female:stockings',
  'female:nakadashi',
  'female:ahegao',
  'female:blowjob',
  'female:paizuri',
  'female:schoolgirl uniform',
  'female:ponytail',
  'female:twintails',
  'female:swimsuit',
  'female:lingerie',
  'female:elf',
  'female:catgirl',
  'female:bunny girl',
  'female:maid',
  'female:milf',
  'female:yuri',
  'female:ffm threesome',
  'female:group',
  'female:harem',
  'female:netorare',
  'female:mind break',
  'female:lactation',
  'female:pregnant',
  'female:kemonomimi',
  'female:monster girl',
  'female:glasses',
  'female:dark skin',
  'female:tanlines',
  'male:sole male',
  'male:shotacon',
  'male:dilf',
  'male:bbm',
  'male:yaoi',
  'male:tomgirl',
  'other:full color',
  'other:uncensored',
  'other:mosaic censorship',
  'other:multi-work series',
  'other:tankoubon',
  'other:webtoon',
  'other:story arc',
  'other:compilation',
  'other:ai generated',
  'other:3d',
  'artist:',
  'group:',
  'character:',
  'parody:',
  'female:',
  'male:',
  'mixed:',
  'other:',
  'uploader:',
]

export function suggestTags(input: string, extraTags: string[] = []): string[] {
  const token = extractActiveSearchToken(input)
  if (token.clean.length < 2) return []

  const pool = Array.from(new Set([...extraTags, ...POPULAR_TAG_SUGGESTIONS]))
  const matches = pool.filter((t) => t.toLowerCase().includes(token.clean))
  return matches.slice(0, 8)
}

export function extractActiveSearchToken(input: string): {
  prefixText: string
  operator: string
  rawToken: string
  clean: string
} {
  // If user ends with a space, they finished the previous token
  if (!input || /\s$/.test(input)) {
    return { prefixText: input, operator: '', rawToken: '', clean: '' }
  }
  // Find the last whitespace outside of quotes
  let inQuotes = false
  let lastSplit = -1
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ch === '"') inQuotes = !inQuotes
    else if (/\s/.test(ch) && !inQuotes) lastSplit = i
  }
  const prefixText = lastSplit >= 0 ? input.slice(0, lastSplit + 1) : ''
  const rawToken = lastSplit >= 0 ? input.slice(lastSplit + 1) : input
  const opMatch = rawToken.match(/^([-~])/)
  const operator = opMatch ? opMatch[1] : ''
  const withoutOp = operator ? rawToken.slice(1) : rawToken
  const clean = withoutOp.replace(/"/g, '').replace(/\$$/, '').trim().toLowerCase()
  return { prefixText, operator, rawToken, clean }
}

const tagSuggestCache = new Map<string, string[]>()

export async function fetchTagSuggestions(input: string): Promise<string[]> {
  const token = extractActiveSearchToken(input)
  if (token.clean.length < 2) return []

  const cached = tagSuggestCache.get(token.clean)
  if (cached) return cached

  try {
    const res = await fetch('https://api.e-hentai.org/api.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      },
      body: JSON.stringify({
        method: 'tagsuggest',
        text: token.clean,
      }),
    })
    if (!res.ok) return []
    const data: any = await res.json()
    const rawTags = data?.tags
    if (!rawTags || typeof rawTags !== 'object') return []

    const list: string[] = []
    const seen = new Set<string>()
    for (const item of Object.values(rawTags) as any[]) {
      const ns = typeof item?.ns === 'string' ? item.ns.trim() : ''
      const tn = typeof item?.tn === 'string' ? item.tn.trim() : ''
      if (!tn) continue
      const full = ns ? `${ns}:${tn}` : tn
      if (seen.has(full)) continue
      seen.add(full)
      list.push(full)
      if (list.length >= 12) break
    }
    if (tagSuggestCache.size > 200) {
      const first = tagSuggestCache.keys().next().value
      if (first) tagSuggestCache.delete(first)
    }
    tagSuggestCache.set(token.clean, list)
    return list
  } catch {
    return []
  }
}

export function formatTagForSearch(tag: string, operator = ''): string {
  if (tag.endsWith(':')) return `${operator}${tag}`
  const colon = tag.indexOf(':')
  if (colon > 0) {
    const ns = tag.slice(0, colon)
    const rawName = tag.slice(colon + 1).trim()
    const unquoted =
      rawName.startsWith('"') && rawName.endsWith('"') ? rawName.slice(1, -1) : rawName
    const cleanName = unquoted.endsWith('$') ? unquoted.slice(0, -1) : unquoted
    if (cleanName.includes(' ')) {
      return `${operator}${ns}:"${cleanName}$"`
    }
    return `${operator}${ns}:${cleanName}$`
  }
  const unquoted = tag.startsWith('"') && tag.endsWith('"') ? tag.slice(1, -1) : tag
  return unquoted.includes(' ') ? `${operator}"${unquoted}"` : `${operator}${unquoted}`
}

export function extractTagsFromSearchHistory(history: readonly string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const tokenRegex = /[-~]?([a-z]+):(?:"([^"]+)"|([^\s]+))/gi
  for (const entry of history) {
    let m: RegExpExecArray | null
    tokenRegex.lastIndex = 0
    while ((m = tokenRegex.exec(entry)) !== null) {
      const ns = m[1].toLowerCase()
      const rawVal = (m[2] ?? m[3] ?? '').replace(/\$$/, '').trim()
      if (!rawVal) continue
      const full = `${ns}:${rawVal}`
      const key = full.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(full)
    }
  }
  return out
}
