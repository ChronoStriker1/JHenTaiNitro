import { useSyncExternalStore } from 'react'
import {
  isValidIgneous,
  nativeAuth,
  nativeStorage,
  setAppearanceMode,
  type LoginCookieResult,
} from './duo'
import {
  DEFAULT_SEARCH_FILTERS,
  normalizeFilters,
  type FeedSource,
  type GallerySummary,
  type SearchFilters,
} from './ehApi'
import { setImageCookieHeader } from './imageCache'

export interface HistoryItem extends GallerySummary {
  lastReadAt: number
}

export type ThemeMode = 'system' | 'light' | 'dark'
export type BrowseListMode = 'grid' | 'compactList' | 'minimalList'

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
  autoBookModeInLandscape: boolean
  readingOrder: 'rtl' | 'ltr'
  firstPageAlone: boolean
  keepScreenAwake: boolean
  showReaderStatusBar: boolean
  invertTapZones: boolean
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
}

interface StoreState {
  settings: AppSettings
  filters: SearchFilters
  history: HistoryItem[]
  bookmarks: GallerySummary[]
  readProgress: Record<string, number>
}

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
  autoBookModeInLandscape: true,
  readingOrder: 'rtl',
  firstPageAlone: true,
  keepScreenAwake: true,
  showReaderStatusBar: true,
  invertTapZones: false,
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
}

function buildCookieHeader(s: AppSettings): string {
  const parts: string[] = []
  if (s.ipbMemberId.trim()) parts.push(`ipb_member_id=${s.ipbMemberId.trim()}`)
  if (s.ipbPassHash.trim()) parts.push(`ipb_pass_hash=${s.ipbPassHash.trim()}`)
  if (isValidIgneous(s.igneous)) parts.push(`igneous=${s.igneous.trim()}`)
  if (s.sk.trim()) parts.push(`sk=${s.sk.trim()}`)
  return parts.join('; ')
}

let state: StoreState = {
  settings: { ...DEFAULT_SETTINGS, ...nativeStorage.getJson<Partial<AppSettings>>('settings', {}) },
  filters: normalizeFilters(nativeStorage.getJson<Partial<SearchFilters> & { language?: string }>('filters', {})),
  history: nativeStorage.getJson<HistoryItem[]>('history', []),
  bookmarks: nativeStorage.getJson<GallerySummary[]>('bookmarks', []),
  readProgress: nativeStorage.getJson<Record<string, number>>('readProgress', {}),
}

setImageCookieHeader(buildCookieHeader(state.settings))
setAppearanceMode(state.settings.themeMode)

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
  const next = { ...state.settings, ...patch }
  state = { ...state, settings: next }
  nativeStorage.setJson('settings', next)
  setImageCookieHeader(buildCookieHeader(next))
  if (patch.themeMode !== undefined) {
    setAppearanceMode(patch.themeMode)
  }
  emit()
}

export function resetPreferences(): void {
  const s = state.settings
  updateSettings({
    ...DEFAULT_SETTINGS,
    // Preserve account credentials & ExHentai toggle
    useExHentai: s.useExHentai,
    userName: s.userName,
    ipbMemberId: s.ipbMemberId,
    ipbPassHash: s.ipbPassHash,
    igneous: s.igneous,
    sk: s.sk,
  })
}

export function updateFilters(patch: Partial<SearchFilters>): void {
  const next = { ...state.filters, ...patch }
  state = { ...state, filters: next }
  nativeStorage.setJson('filters', next)
  emit()
}

export function resetFilters(): void {
  state = { ...state, filters: { ...DEFAULT_SEARCH_FILTERS } }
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
  const item: HistoryItem = { ...gallery, lastReadAt: Date.now() }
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
    : [gallery, ...state.bookmarks]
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
