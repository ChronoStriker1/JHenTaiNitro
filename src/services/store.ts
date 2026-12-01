import { useSyncExternalStore } from 'react'
import { nativeStorage } from './duo'
import type { GallerySummary } from './ehApi'
import { setImageCookieHeader } from './imageCache'

export interface HistoryItem extends GallerySummary {
  lastReadAt: number
}

export interface AppSettings {
  autoBookModeInLandscape: boolean
  readingOrder: 'rtl' | 'ltr'
  firstPageAlone: boolean
  useExHentai: boolean
  ipbMemberId: string
  ipbPassHash: string
  igneous: string
}

interface StoreState {
  settings: AppSettings
  history: HistoryItem[]
  bookmarks: GallerySummary[]
  readProgress: Record<string, number>
}

const DEFAULT_SETTINGS: AppSettings = {
  autoBookModeInLandscape: true,
  readingOrder: 'rtl',
  firstPageAlone: true,
  useExHentai: false,
  ipbMemberId: '',
  ipbPassHash: '',
  igneous: '',
}

function buildCookieHeader(s: AppSettings): string {
  const parts: string[] = []
  if (s.ipbMemberId.trim()) parts.push(`ipb_member_id=${s.ipbMemberId.trim()}`)
  if (s.ipbPassHash.trim()) parts.push(`ipb_pass_hash=${s.ipbPassHash.trim()}`)
  if (s.igneous.trim()) parts.push(`igneous=${s.igneous.trim()}`)
  return parts.join('; ')
}

let state: StoreState = {
  settings: { ...DEFAULT_SETTINGS, ...nativeStorage.getJson<Partial<AppSettings>>('settings', {}) },
  history: nativeStorage.getJson<HistoryItem[]>('history', []),
  bookmarks: nativeStorage.getJson<GallerySummary[]>('bookmarks', []),
  readProgress: nativeStorage.getJson<Record<string, number>>('readProgress', {}),
}

setImageCookieHeader(buildCookieHeader(state.settings))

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

export function updateSettings(patch: Partial<AppSettings>): void {
  const next = { ...state.settings, ...patch }
  state = { ...state, settings: next }
  nativeStorage.setJson('settings', next)
  setImageCookieHeader(buildCookieHeader(next))
  emit()
}

export function recordHistory(gallery: GallerySummary): void {
  const filtered = state.history.filter((h) => h.gid !== gallery.gid)
  const item: HistoryItem = { ...gallery, lastReadAt: Date.now() }
  const next = [item, ...filtered].slice(0, 40)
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
