import { useSyncExternalStore } from 'react'
import {
  isValidIgneous,
  nativeAuth,
  nativeOfflineFiles,
  nativeStorage,
  setAppearanceMode,
  setPrivacyBlurEnabled,
  type LoginCookieResult,
} from './duo'
import {
  DEFAULT_SEARCH_FILTERS,
  normalizeFilters,
  setCustomOrigin,
  type FeedSource,
  type GalleryDetail,
  type GallerySummary,
  type MyTagEntry,
  type SearchFilters,
} from './ehApi'
import { setImageCookieHeader, setMaxImageRetries } from './imageCache'

export interface HistoryItem extends GallerySummary {
  lastReadAt: number
}

export interface QuickSearchPreset {
  id: string
  name: string
  query: string
  filters: SearchFilters
}

export type BlockRuleTarget = 'title' | 'uploader' | 'tag' | 'any'

export interface LocalBlockRule {
  id: string
  target: BlockRuleTarget
  pattern: string
  isRegex: boolean
  enabled: boolean
}

export type OfflineDownloadStatus = 'queued' | 'downloading' | 'paused' | 'completed' | 'error'

export interface OfflineGalleryRecord {
  gid: number
  token: string
  url: string
  title: string
  japaneseTitle?: string
  category: string
  uploader: string
  publishTime: string
  rating: number
  pageCount: number
  fileSize: string
  coverUrl: string
  localCoverPath?: string
  group: string
  status: OfflineDownloadStatus
  downloadedPages: number
  error?: string
  addedAt: number
  pagePaths: Record<number, string>
  pageUrls?: Record<number, string>
  tags: string[]
  tagsByNamespace: Record<string, string[]>
}

export type ThemeMode = 'system' | 'light' | 'dark'
export type BrowseListMode = 'grid' | 'compactList' | 'minimalList'
export type ReaderMode = 'paged' | 'webtoon'
export type TapZonePreset = 'standard' | 'inverted' | 'leftHanded' | 'rightHanded' | 'edgesOnly'

export interface AppSettings {
  // Account & Site
  useExHentai: boolean
  redirectToEhOnFallback: boolean
  userName: string
  ipbMemberId: string
  ipbPassHash: string
  igneous: string
  sk: string
  // Appearance & Style
  themeMode: ThemeMode
  listMode: BrowseListMode
  gridColumns: number // 0 = Auto (fold-aware 4/2)
  detailThumbColumns: number // 0 = Auto (3)
  // Reader & iPhone Duo
  readerMode: ReaderMode
  autoBookModeInLandscape: boolean
  readingOrder: 'rtl' | 'ltr'
  firstPageAlone: boolean
  keepScreenAwake: boolean
  showReaderStatusBar: boolean
  invertTapZones: boolean
  tapZonePreset: TapZonePreset
  autoPageTurnSeconds: number // 0 = off
  readerPageSpacing: number // 0 | 4 | 8 | 12
  preloadPageCount: number // 1 | 2 | 3 | 5
  readerWidthPercent: number // 100 | 90 | 80
  // Browsing & Preferences
  defaultFeed: FeedSource
  autoLoadMore: boolean
  showJapaneseTitle: boolean
  showComments: boolean
  showAllComments: boolean
  showTagsOnList: boolean
  // Downloads & H@H
  downloadOriginalByDefault: boolean
  preferredHHResolution: 'org' | '2400' | '1600' | '1280' | '980' | '780'
  preferredArchiveQuality: 'original' | 'resample'
  openUnlockedArchiveInSafari: boolean
  defaultDownloadGroup: string
  // Security & Privacy
  appLockEnabled: boolean
  privacyBlurEnabled: boolean
  // Network
  customDomain: string
  imageLoadRetries: number
}

interface StoreState {
  settings: AppSettings
  filters: SearchFilters
  history: HistoryItem[]
  bookmarks: GallerySummary[]
  readProgress: Record<string, number>
  searchHistory: string[]
  quickSearches: QuickSearchPreset[]
  blockRules: LocalBlockRule[]
  favoriteCategories: string[]
  myTags: MyTagEntry[]
  offlineGalleries: OfflineGalleryRecord[]
}

export const DEFAULT_FAVORITE_CATEGORIES: string[] = Array.from(
  { length: 10 },
  (_, i) => `Favorites ${i}`,
)

export const DEFAULT_SETTINGS: AppSettings = {
  useExHentai: false,
  redirectToEhOnFallback: true,
  userName: '',
  ipbMemberId: '',
  ipbPassHash: '',
  igneous: '',
  sk: '',
  themeMode: 'system',
  listMode: 'grid',
  gridColumns: 0,
  detailThumbColumns: 0,
  readerMode: 'paged',
  autoBookModeInLandscape: true,
  readingOrder: 'rtl',
  firstPageAlone: true,
  keepScreenAwake: true,
  showReaderStatusBar: true,
  invertTapZones: false,
  tapZonePreset: 'standard',
  autoPageTurnSeconds: 0,
  readerPageSpacing: 0,
  preloadPageCount: 2,
  readerWidthPercent: 100,
  defaultFeed: 'popular',
  autoLoadMore: true,
  showJapaneseTitle: true,
  showComments: true,
  showAllComments: false,
  showTagsOnList: true,
  downloadOriginalByDefault: true,
  preferredHHResolution: 'org',
  preferredArchiveQuality: 'original',
  openUnlockedArchiveInSafari: true,
  defaultDownloadGroup: 'Default',
  appLockEnabled: false,
  privacyBlurEnabled: false,
  customDomain: '',
  imageLoadRetries: 2,
}

function buildCookieHeader(s: AppSettings): string {
  const parts: string[] = []
  if (s.ipbMemberId.trim()) parts.push(`ipb_member_id=${s.ipbMemberId.trim()}`)
  if (s.ipbPassHash.trim()) parts.push(`ipb_pass_hash=${s.ipbPassHash.trim()}`)
  if (isValidIgneous(s.igneous)) parts.push(`igneous=${s.igneous.trim()}`)
  if (s.sk.trim()) parts.push(`sk=${s.sk.trim()}`)
  return parts.join('; ')
}

export function mergeLoadedSettings(raw: Partial<AppSettings>): AppSettings {
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...raw,
  }
  if (raw.tapZonePreset === undefined && raw.invertTapZones === true) {
    merged.tapZonePreset = 'inverted'
  }
  if (merged.tapZonePreset === 'inverted') {
    merged.invertTapZones = true
  } else if (raw.tapZonePreset !== undefined && raw.invertTapZones === undefined) {
    merged.invertTapZones = false
  }
  return merged
}

export function toGallerySummary(gallery: GallerySummary): GallerySummary {
  return {
    gid: gallery.gid,
    token: gallery.token,
    url: gallery.url,
    title: gallery.title,
    category: gallery.category,
    coverUrl: gallery.coverUrl,
    uploader: gallery.uploader,
    publishTime: gallery.publishTime,
    pageCount: gallery.pageCount,
    rating: gallery.rating,
    ...(gallery.language !== undefined ? { language: gallery.language } : {}),
    tags: Array.isArray(gallery.tags) ? [...gallery.tags] : [],
  }
}

const loadedSettings: AppSettings = mergeLoadedSettings(
  nativeStorage.getJson<Partial<AppSettings>>('settings', {}),
)

// Recover any interrupted downloads from a previous app session as 'paused'
const loadedOffline = nativeStorage
  .getJson<OfflineGalleryRecord[]>('offlineGalleries', [])
  .map((item) =>
    item.status === 'downloading' || item.status === 'queued'
      ? { ...item, status: 'paused' as OfflineDownloadStatus }
      : item,
  )

let state: StoreState = {
  settings: loadedSettings,
  filters: normalizeFilters(
    nativeStorage.getJson<Partial<SearchFilters> & { language?: string }>('filters', {}),
  ),
  history: nativeStorage.getJson<HistoryItem[]>('history', []),
  bookmarks: nativeStorage.getJson<GallerySummary[]>('bookmarks', []).map(toGallerySummary),
  readProgress: nativeStorage.getJson<Record<string, number>>('readProgress', {}),
  searchHistory: nativeStorage.getJson<string[]>('searchHistory', []),
  quickSearches: nativeStorage.getJson<QuickSearchPreset[]>('quickSearches', []),
  blockRules: nativeStorage.getJson<LocalBlockRule[]>('blockRules', []),
  favoriteCategories: nativeStorage.getJson<string[]>(
    'favoriteCategories',
    DEFAULT_FAVORITE_CATEGORIES,
  ),
  myTags: nativeStorage.getJson<MyTagEntry[]>('myTags', []),
  offlineGalleries: loadedOffline,
}

setImageCookieHeader(buildCookieHeader(state.settings))
setAppearanceMode(state.settings.themeMode)
setPrivacyBlurEnabled(state.settings.privacyBlurEnabled)
setCustomOrigin(state.settings.customDomain)
setMaxImageRetries(state.settings.imageLoadRetries)

const listeners = new Set<() => void>()

function emit() {
  for (const fn of listeners) fn()
}

export function subscribeStore(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getStoreState(): StoreState {
  return state
}

export function useAppStore(): StoreState {
  return useSyncExternalStore(subscribeStore, getStoreState)
}

export function getCookieHeader(): string {
  return buildCookieHeader(state.settings)
}

export function hasLoggedIn(s: AppSettings = state.settings): boolean {
  return s.ipbMemberId.trim().length > 0 && s.ipbPassHash.trim().length > 0
}

export function updateSettings(patch: Partial<AppSettings>): void {
  const syncedPatch: Partial<AppSettings> = { ...patch }
  if (patch.tapZonePreset !== undefined && patch.invertTapZones === undefined) {
    syncedPatch.invertTapZones = patch.tapZonePreset === 'inverted'
  } else if (patch.invertTapZones !== undefined && patch.tapZonePreset === undefined) {
    syncedPatch.tapZonePreset = patch.invertTapZones
      ? 'inverted'
      : state.settings.tapZonePreset === 'inverted'
        ? 'standard'
        : state.settings.tapZonePreset
  }
  const next = { ...state.settings, ...syncedPatch }
  state = { ...state, settings: next }
  nativeStorage.setJson('settings', next)
  setImageCookieHeader(buildCookieHeader(next))
  if (syncedPatch.themeMode !== undefined) {
    setAppearanceMode(syncedPatch.themeMode)
  }
  if (syncedPatch.privacyBlurEnabled !== undefined) {
    setPrivacyBlurEnabled(syncedPatch.privacyBlurEnabled)
  }
  if (syncedPatch.customDomain !== undefined) {
    setCustomOrigin(syncedPatch.customDomain)
  }
  if (syncedPatch.imageLoadRetries !== undefined) {
    setMaxImageRetries(syncedPatch.imageLoadRetries)
  }
  emit()
}

export function resetPreferences(): void {
  const s = state.settings
  updateSettings({
    ...DEFAULT_SETTINGS,
    useExHentai: s.useExHentai,
    redirectToEhOnFallback: s.redirectToEhOnFallback,
    userName: s.userName,
    ipbMemberId: s.ipbMemberId,
    ipbPassHash: s.ipbPassHash,
    igneous: s.igneous,
    sk: s.sk,
    appLockEnabled: s.appLockEnabled,
    privacyBlurEnabled: s.privacyBlurEnabled,
    customDomain: s.customDomain,
  })
}

export function updateFilters(patch: Partial<SearchFilters>): void {
  const next = normalizeFilters({ ...state.filters, ...patch })
  state = { ...state, filters: next }
  nativeStorage.setJson('filters', next)
  emit()
}

export function resetFilters(): void {
  state = { ...state, filters: { ...DEFAULT_SEARCH_FILTERS, languages: [] } }
  nativeStorage.setJson('filters', state.filters)
  emit()
}

export function applyLoginResult(result: LoginCookieResult): void {
  const igneous = isValidIgneous(result.igneous) ? result.igneous!.trim() : ''
  updateSettings({
    ipbMemberId: result.ipbMemberId?.trim() ?? '',
    ipbPassHash: result.ipbPassHash?.trim() ?? '',
    igneous,
    sk: result.sk?.trim() ?? '',
    userName: result.userName?.trim() || 'EHUser',
    useExHentai: igneous.length > 0 ? true : state.settings.useExHentai,
  })
}

export function logoutAccount(): void {
  nativeAuth.clearWebCookies()
  updateSettings({
    userName: '',
    ipbMemberId: '',
    ipbPassHash: '',
    igneous: '',
    sk: '',
    useExHentai: false,
  })
}

export function recordHistory(gallery: GallerySummary): void {
  const filtered = state.history.filter((h) => h.gid !== gallery.gid)
  const item: HistoryItem = { ...toGallerySummary(gallery), lastReadAt: Date.now() }
  const next = [item, ...filtered].slice(0, 60)
  state = { ...state, history: next }
  nativeStorage.setJson('history', next)
  emit()
}

export function setReadProgress(gid: number, pageIndex: number): void {
  const key = String(gid)
  if (state.readProgress[key] === pageIndex) return
  const next = { ...state.readProgress, [key]: pageIndex }
  state = { ...state, readProgress: next }
  nativeStorage.setJson('readProgress', next)
  emit()
}

export function getReadProgress(gid: number): number {
  return state.readProgress[String(gid)] ?? 0
}

export function toggleBookmark(gallery: GallerySummary): boolean {
  const exists = state.bookmarks.some((b) => b.gid === gallery.gid)
  const next = exists
    ? state.bookmarks.filter((b) => b.gid !== gallery.gid)
    : [toGallerySummary(gallery), ...state.bookmarks]
  state = { ...state, bookmarks: next }
  nativeStorage.setJson('bookmarks', next)
  emit()
  return !exists
}

export function isBookmarked(gid: number): boolean {
  return state.bookmarks.some((b) => b.gid === gid)
}

export function clearHistory(): void {
  state = { ...state, history: [], readProgress: {} }
  nativeStorage.setJson('history', [])
  nativeStorage.setJson('readProgress', {})
  emit()
}

// Search History
export function addSearchHistory(query: string): void {
  const q = query.trim()
  if (!q) return
  const next = [q, ...state.searchHistory.filter((item) => item !== q)].slice(0, 30)
  state = { ...state, searchHistory: next }
  nativeStorage.setJson('searchHistory', next)
  emit()
}

export function removeSearchHistory(query: string): void {
  const next = state.searchHistory.filter((item) => item !== query)
  state = { ...state, searchHistory: next }
  nativeStorage.setJson('searchHistory', next)
  emit()
}

export function clearSearchHistory(): void {
  state = { ...state, searchHistory: [] }
  nativeStorage.setJson('searchHistory', [])
  emit()
}

// Quick Searches
export function addQuickSearch(name: string, query: string, filters: SearchFilters): void {
  const preset: QuickSearchPreset = {
    id: `qs_${Date.now()}`,
    name: name.trim() || query.trim() || 'Saved Search',
    query: query.trim(),
    filters: normalizeFilters(filters),
  }
  const next = [preset, ...state.quickSearches]
  state = { ...state, quickSearches: next }
  nativeStorage.setJson('quickSearches', next)
  emit()
}

export function removeQuickSearch(id: string): void {
  const next = state.quickSearches.filter((q) => q.id !== id)
  state = { ...state, quickSearches: next }
  nativeStorage.setJson('quickSearches', next)
  emit()
}

// Local Block Rules
export function addBlockRule(rule: Omit<LocalBlockRule, 'id'>): void {
  if (!rule.pattern.trim()) return
  const item: LocalBlockRule = {
    id: `br_${Date.now()}`,
    target: rule.target,
    pattern: rule.pattern.trim(),
    isRegex: rule.isRegex,
    enabled: rule.enabled,
  }
  const next = [item, ...state.blockRules]
  state = { ...state, blockRules: next }
  nativeStorage.setJson('blockRules', next)
  emit()
}

export function toggleBlockRule(id: string): void {
  const next = state.blockRules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
  state = { ...state, blockRules: next }
  nativeStorage.setJson('blockRules', next)
  emit()
}

export function removeBlockRule(id: string): void {
  const next = state.blockRules.filter((r) => r.id !== id)
  state = { ...state, blockRules: next }
  nativeStorage.setJson('blockRules', next)
  emit()
}

function matchesTagRule(tag: string, needle: string): boolean {
  const lowerTag = tag.toLowerCase()
  if (needle.includes(':')) {
    if (needle.endsWith(':')) {
      return lowerTag.startsWith(needle)
    }
    return lowerTag === needle
  }
  const colon = lowerTag.indexOf(':')
  const tagName = colon >= 0 ? lowerTag.slice(colon + 1) : lowerTag
  return tagName.includes(needle)
}

export function isGalleryBlocked(gallery: GallerySummary, rules: LocalBlockRule[]): boolean {
  for (const rule of rules) {
    if (!rule.enabled || !rule.pattern.trim()) continue
    const textHaystacks: string[] = []
    if (rule.target === 'title' || rule.target === 'any') textHaystacks.push(gallery.title)
    if (rule.target === 'uploader' || rule.target === 'any') textHaystacks.push(gallery.uploader)
    const checkTags = rule.target === 'tag' || rule.target === 'any'

    if (rule.isRegex) {
      try {
        const re = new RegExp(rule.pattern, 'i')
        if (textHaystacks.some((h) => re.test(h))) return true
        if (checkTags && gallery.tags.some((t) => re.test(t))) return true
      } catch {
        const needle = rule.pattern.toLowerCase()
        if (textHaystacks.some((h) => h.toLowerCase().includes(needle))) return true
        if (checkTags && gallery.tags.some((t) => matchesTagRule(t, needle))) return true
      }
    } else {
      const needle = rule.pattern.toLowerCase()
      if (textHaystacks.some((h) => h.toLowerCase().includes(needle))) return true
      if (checkTags && gallery.tags.some((t) => matchesTagRule(t, needle))) return true
    }
  }
  return false
}

// Favorite Categories & My Tags
export function setFavoriteCategories(names: string[]): void {
  if (names.length !== 10) return
  state = { ...state, favoriteCategories: names }
  nativeStorage.setJson('favoriteCategories', names)
  emit()
}

export function setMyTags(tags: MyTagEntry[]): void {
  state = { ...state, myTags: tags }
  nativeStorage.setJson('myTags', tags)
  emit()
}

export function getWatchedTagColor(tagFull: string, myTags: MyTagEntry[]): string | undefined {
  const lower = tagFull.toLowerCase()
  const found = myTags.find((t) => t.watched && t.tag.toLowerCase() === lower)
  if (!found) return undefined
  return found.color || '#34c759'
}

// Offline Downloads State
export function upsertOfflineGallery(record: OfflineGalleryRecord): void {
  const exists = state.offlineGalleries.some((g) => g.gid === record.gid)
  const next = exists
    ? state.offlineGalleries.map((g) => (g.gid === record.gid ? record : g))
    : [record, ...state.offlineGalleries]
  state = { ...state, offlineGalleries: next }
  nativeStorage.setJson('offlineGalleries', next)
  emit()
}

export function patchOfflineGallery(gid: number, patch: Partial<OfflineGalleryRecord>): void {
  const next = state.offlineGalleries.map((g) => (g.gid === gid ? { ...g, ...patch } : g))
  state = { ...state, offlineGalleries: next }
  nativeStorage.setJson('offlineGalleries', next)
  emit()
}

export function removeOfflineGallery(gid: number): void {
  nativeOfflineFiles.deleteDirectory(String(gid))
  const next = state.offlineGalleries.filter((g) => g.gid !== gid)
  state = { ...state, offlineGalleries: next }
  nativeStorage.setJson('offlineGalleries', next)
  emit()
}

const beforeClearOfflineListeners = new Set<() => void>()

export function registerBeforeClearOfflineGalleries(listener: () => void): () => void {
  beforeClearOfflineListeners.add(listener)
  return () => beforeClearOfflineListeners.delete(listener)
}

export function clearAllOfflineGalleries(): void {
  for (const fn of beforeClearOfflineListeners) {
    fn()
  }
  nativeOfflineFiles.deleteDirectory('')
  state = { ...state, offlineGalleries: [] }
  nativeStorage.setJson('offlineGalleries', [])
  emit()
}

export function getOfflineGallery(gid: number): OfflineGalleryRecord | undefined {
  return state.offlineGalleries.find((g) => g.gid === gid)
}

export function offlineRecordToDetail(record: OfflineGalleryRecord): GalleryDetail {
  const thumbnails = Array.from({ length: record.pageCount }, (_, idx) => {
    const localPath = record.pagePaths[idx]
    return {
      index: idx,
      pageUrl: record.pageUrls?.[idx] ?? '',
      thumbUrl: localPath ? `local://${localPath}` : '',
    }
  })
  return {
    gid: record.gid,
    token: record.token,
    url: record.url,
    title: record.title,
    japaneseTitle: record.japaneseTitle,
    category: record.category,
    coverUrl: record.localCoverPath ? `local://${record.localCoverPath}` : record.coverUrl,
    uploader: record.uploader,
    publishTime: record.publishTime,
    pageCount: record.pageCount,
    rating: record.rating,
    fileSize: record.fileSize,
    favoritedCount: '0',
    tags: record.tags,
    tagsByNamespace: record.tagsByNamespace,
    comments: [],
    thumbnails,
    loadedThumbPages: 999,
  }
}
