import { useEffect, useRef, useState } from 'react'
import {
  DuoFold,
  type FoldRect,
  type IgneousResult,
  type LoginCookieResult,
  type ScopedHttpResponse,
  type ScreenMetrics,
} from 'app-duofold'
import { getAllowedCustomOrigin, getCookieHeaderForUrl } from './cookiePolicy'

let cachedDuoClass: typeof DuoFold | undefined
let cachedNativeDuo: DuoFold | undefined

function getNativeDuo(): DuoFold {
  if (!cachedNativeDuo || cachedDuoClass !== DuoFold) {
    cachedDuoClass = DuoFold
    cachedNativeDuo = new DuoFold()
  }
  return cachedNativeDuo
}

const nativeDuo = new Proxy({} as DuoFold, {
  get(_target, prop) {
    const instance = getNativeDuo() as any
    const val = instance[prop]
    return typeof val === 'function' ? val.bind(instance) : val
  },
})

export type { IgneousResult, LoginCookieResult, ScopedHttpResponse }

export interface DuoLayoutState {
  width: number
  height: number
  scale: number
  hasVerticalBar: boolean
  folds: FoldRect[]
  verticalFold: FoldRect | null
  horizontalFold: FoldRect | null
  isWideLandscape: boolean
}

function deriveState(m: ScreenMetrics): DuoLayoutState {
  const verticalFold =
    m.folds.find((f) => f.height > f.width && f.left > 0 && f.left + f.width < m.width) ?? null
  const horizontalFold =
    m.folds.find((f) => f.width > f.height && f.top > 0 && f.top + f.height < m.height) ?? null
  const isWideLandscape = m.width >= 600 && m.height >= 500 && m.width > m.height

  return {
    width: m.width,
    height: m.height,
    scale: m.scale || 3,
    hasVerticalBar: m.hasVerticalBar,
    folds: m.folds,
    verticalFold,
    horizontalFold,
    isWideLandscape,
  }
}

let currentMetrics: DuoLayoutState = (() => {
  try {
    return deriveState(nativeDuo.getMetrics())
  } catch {
    return {
      width: 466,
      height: 678,
      scale: 3,
      hasVerticalBar: false,
      folds: [],
      verticalFold: null,
      horizontalFold: null,
      isWideLandscape: false,
    }
  }
})()

const listeners = new Set<(s: DuoLayoutState) => void>()
let observing = false

function sameMetrics(a: DuoLayoutState, b: DuoLayoutState): boolean {
  if (
    Math.abs(a.width - b.width) > 0.5 ||
    Math.abs(a.height - b.height) > 0.5 ||
    a.hasVerticalBar !== b.hasVerticalBar ||
    a.folds.length !== b.folds.length
  ) {
    return false
  }
  for (let i = 0; i < a.folds.length; i++) {
    const fa = a.folds[i]
    const fb = b.folds[i]
    if (
      Math.abs(fa.left - fb.left) > 0.5 ||
      Math.abs(fa.top - fb.top) > 0.5 ||
      Math.abs(fa.width - fb.width) > 0.5 ||
      Math.abs(fa.height - fb.height) > 0.5
    ) {
      return false
    }
  }
  return true
}

function ensureObserving() {
  if (observing) return
  observing = true
  try {
    nativeDuo.startObserving((metrics) => {
      const next = deriveState(metrics)
      if (!sameMetrics(currentMetrics, next)) {
        currentMetrics = next
        for (const fn of listeners) {
          fn(next)
        }
      }
    })
  } catch (e) {
    console.error('DuoFold startObserving failed:', e)
  }
}

export function useDuoMetrics(): DuoLayoutState {
  const [state, setState] = useState<DuoLayoutState>(currentMetrics)
  useEffect(() => {
    ensureObserving()
    const sync = () => {
      try {
        const fresh = deriveState(nativeDuo.getMetrics())
        if (!sameMetrics(currentMetrics, fresh)) {
          currentMetrics = fresh
        }
        setState(currentMetrics)
      } catch {
        // ignore before window ready
      }
    }
    sync()
    const listener = (next: DuoLayoutState) => setState(next)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])
  return state
}

export function dismissKeyboard(): void {
  try {
    nativeDuo.dismissKeyboard()
  } catch {
    // ignore
  }
}

export function setKeepScreenAwake(enabled: boolean): void {
  try {
    nativeDuo.setKeepScreenAwake(enabled)
  } catch {
    // ignore
  }
}

export function setAppearanceMode(mode: 'system' | 'light' | 'dark'): void {
  try {
    nativeDuo.setAppearanceMode(mode)
  } catch {
    // ignore
  }
}

export function openExternalUrl(url: string): void {
  try {
    nativeDuo.openUrl(url)
  } catch {
    // ignore
  }
}

export async function authenticateUser(reason: string): Promise<boolean> {
  try {
    return await nativeDuo.authenticateUser(reason)
  } catch {
    return true
  }
}

export function setPrivacyBlurEnabled(enabled: boolean): void {
  try {
    nativeDuo.setPrivacyBlurEnabled(enabled)
  } catch {
    // ignore
  }
}

export async function saveImageToPhotos(imageUrl: string, cookieHeader: string): Promise<string> {
  try {
    const allowedOrigin = getAllowedCustomOrigin()
    return await nativeDuo.saveImageToPhotos(
      imageUrl,
      getCookieHeaderForUrl(imageUrl, cookieHeader, allowedOrigin),
      allowedOrigin,
    )
  } catch (e) {
    return `Error: ${e instanceof Error ? e.message : String(e)}`
  }
}

export async function fetchScopedHttp(params: {
  url: string
  method?: string
  contentType?: string
  accept?: string
  bodyBase64?: string
  cookieHeader: string
  allowedOrigin?: string
}): Promise<ScopedHttpResponse> {
  const allowedOrigin = params.allowedOrigin ?? getAllowedCustomOrigin()
  const scopedCookie = getCookieHeaderForUrl(params.url, params.cookieHeader, allowedOrigin)
  return nativeDuo.fetchScopedHttp(
    params.url,
    params.method ?? 'GET',
    params.contentType ?? '',
    params.accept ?? '',
    params.bodyBase64 ?? '',
    scopedCookie,
    allowedOrigin,
  )
}

export function shareItem(content: string, isLocalFile = false): void {
  try {
    nativeDuo.shareItem(content, isLocalFile)
  } catch {
    // ignore
  }
}

export async function pickImageBase64(): Promise<string | undefined> {
  try {
    return await nativeDuo.pickImageBase64()
  } catch {
    return undefined
  }
}

export const nativeOfflineFiles = {
  async download(url: string, relativePath: string, cookieHeader: string): Promise<boolean> {
    try {
      const allowedOrigin = getAllowedCustomOrigin()
      return await nativeDuo.downloadFile(
        url,
        relativePath,
        getCookieHeaderForUrl(url, cookieHeader, allowedOrigin),
        allowedOrigin,
      )
    } catch {
      return false
    }
  },
  exists(relativePath: string): boolean {
    try {
      return nativeDuo.localFileExists(relativePath)
    } catch {
      return false
    }
  },
  async readBase64(relativePath: string): Promise<string | undefined> {
    try {
      return await nativeDuo.readLocalFileBase64(relativePath)
    } catch {
      return undefined
    }
  },
  deleteDirectory(relativePath: string): void {
    try {
      nativeDuo.deleteLocalDirectory(relativePath)
    } catch {
      // ignore
    }
  },
  totalSizeBytes(): number {
    try {
      return nativeDuo.getDownloadsSizeBytes()
    } catch {
      return 0
    }
  },
}

export function useReaderPinchZoom(enabled: boolean, onScaleFactor: (factor: number) => void): void {
  const cbRef = useRef(onScaleFactor)
  cbRef.current = onScaleFactor
  useEffect(() => {
    if (!enabled) return
    try {
      nativeDuo.startReaderPinchObserver((factor) => {
        cbRef.current(factor)
      })
    } catch {
      // ignore
    }
    return () => {
      try {
        nativeDuo.stopReaderPinchObserver()
      } catch {
        // ignore
      }
    }
  }, [enabled])
}

type ScrollDirectionHandler = (direction: 'up' | 'down' | 'top') => void

let nextScrollSubId = 1
const scrollDirectionStack: Array<{ id: number; cb: ScrollDirectionHandler }> = []
const scrollEndStack: Array<{ id: number; cb: () => void }> = []

function bindTopScrollDirectionObserver(): void {
  if (scrollDirectionStack.length === 0) {
    try {
      nativeDuo.stopScrollDirectionObserver()
    } catch {}
    return
  }
  try {
    nativeDuo.startScrollDirectionObserver((dir) => {
      if (dir !== 'up' && dir !== 'down' && dir !== 'top') return
      const top = scrollDirectionStack[scrollDirectionStack.length - 1]
      top?.cb(dir)
    })
  } catch {}
}

function bindTopScrollEndObserver(): void {
  if (scrollEndStack.length === 0) {
    try {
      nativeDuo.stopScrollEndObserver()
    } catch {}
    return
  }
  try {
    nativeDuo.startScrollEndObserver(() => {
      const top = scrollEndStack[scrollEndStack.length - 1]
      top?.cb()
    })
  } catch {}
}

export function subscribeScrollDirection(onDirection: ScrollDirectionHandler): () => void {
  const id = nextScrollSubId++
  scrollDirectionStack.push({ id, cb: onDirection })
  bindTopScrollDirectionObserver()
  return () => {
    const idx = scrollDirectionStack.findIndex((entry) => entry.id === id)
    if (idx === -1) return
    const wasTop = idx === scrollDirectionStack.length - 1
    scrollDirectionStack.splice(idx, 1)
    if (scrollDirectionStack.length === 0 || wasTop) {
      bindTopScrollDirectionObserver()
    }
  }
}

export function subscribeScrollNearBottom(onNearBottom: () => void): () => void {
  const id = nextScrollSubId++
  scrollEndStack.push({ id, cb: onNearBottom })
  bindTopScrollEndObserver()
  return () => {
    const idx = scrollEndStack.findIndex((entry) => entry.id === id)
    if (idx === -1) return
    const wasTop = idx === scrollEndStack.length - 1
    scrollEndStack.splice(idx, 1)
    if (scrollEndStack.length === 0 || wasTop) {
      bindTopScrollEndObserver()
    }
  }
}

export function useScrollDirection(
  enabled: boolean,
  onDirection: ScrollDirectionHandler,
): void {
  const cbRef = useRef(onDirection)
  cbRef.current = onDirection
  useEffect(() => {
    if (!enabled) return
    return subscribeScrollDirection((dir) => {
      cbRef.current(dir)
    })
  }, [enabled])
}

export function useScrollNearBottom(enabled: boolean, onNearBottom: () => void): void {
  const cbRef = useRef(onNearBottom)
  cbRef.current = onNearBottom
  useEffect(() => {
    if (!enabled) return
    return subscribeScrollNearBottom(() => {
      cbRef.current()
    })
  }, [enabled])
}

export function scrollPrimaryScrollViewToY(y: number, animated = false): void {
  try {
    nativeDuo.scrollPrimaryScrollViewToY(y, animated)
  } catch {}
}

export function useScrollOffset(enabled: boolean, onOffsetY: (y: number) => void): void {
  const cbRef = useRef(onOffsetY)
  cbRef.current = onOffsetY
  useEffect(() => {
    if (!enabled) return
    try {
      nativeDuo.startScrollOffsetObserver((y) => {
        cbRef.current(y)
      })
    } catch {}
    return () => {
      try {
        nativeDuo.stopScrollOffsetObserver()
      } catch {}
    }
  }, [enabled])
}

export const nativeClipboard = {
  get(): string | undefined {
    try {
      return nativeDuo.getClipboard()
    } catch {
      return undefined
    }
  },
  set(text: string): void {
    try {
      nativeDuo.setClipboard(text)
    } catch {
      // ignore
    }
  },
}

export interface ParsedCookies {
  ipbMemberId?: string
  ipbPassHash?: string
  igneous?: string
  sk?: string
}

export function parseCookieString(raw: string): ParsedCookies {
  const ipbMemberId = raw.match(/ipb_member_id[=:]\s*([a-zA-Z0-9_-]+)/i)?.[1]
  const ipbPassHash = raw.match(/ipb_pass_hash[=:]\s*([a-zA-Z0-9_-]+)/i)?.[1]
  const igneous = raw.match(/igneous[=:]\s*([a-zA-Z0-9_-]+)/i)?.[1]
  const sk = raw.match(/\bsk[=:]\s*([a-zA-Z0-9_-]+)/i)?.[1]
  return { ipbMemberId, ipbPassHash, igneous, sk }
}

export function isValidIgneous(value?: string): boolean {
  if (!value) return false
  const v = value.trim().toLowerCase()
  return v.length > 0 && v !== 'null' && v !== 'mystery' && v !== 'deleted'
}

export const nativeAuth = {
  loginWithPassword(username: string, password: string): Promise<LoginCookieResult> {
    dismissKeyboard()
    return nativeDuo.loginWithPassword(username, password)
  },
  verifyCookiesOnline(ipbMemberId: string, ipbPassHash: string, igneous: string): Promise<LoginCookieResult> {
    dismissKeyboard()
    return nativeDuo.verifyCookiesOnline(ipbMemberId, ipbPassHash, igneous)
  },
  verifyCookiesViaWebView(ipbMemberId: string, ipbPassHash: string, igneous: string): Promise<LoginCookieResult> {
    dismissKeyboard()
    return nativeDuo.verifyCookiesViaWebView(ipbMemberId, ipbPassHash, igneous)
  },
  openWebLogin(): Promise<LoginCookieResult> {
    dismissKeyboard()
    return nativeDuo.openWebLogin()
  },
  refreshIgneous(ipbMemberId: string, ipbPassHash: string): Promise<IgneousResult> {
    dismissKeyboard()
    return nativeDuo.refreshIgneous(ipbMemberId, ipbPassHash)
  },
  clearWebCookies(): void {
    try {
      nativeDuo.clearWebCookies()
    } catch {
      // ignore
    }
  },
}

export const nativeStorage = {
  get(key: string): string | undefined {
    try {
      return nativeDuo.getStorage(key)
    } catch {
      return undefined
    }
  },
  set(key: string, value: string): void {
    try {
      nativeDuo.setStorage(key, value)
    } catch {
      // ignore
    }
  },
  remove(key: string): void {
    try {
      nativeDuo.removeStorage(key)
    } catch {
      // ignore
    }
  },
  getJson<T>(key: string, fallback: T): T {
    const raw = nativeStorage.get(key)
    if (!raw) return fallback
    try {
      return JSON.parse(raw) as T
    } catch {
      return fallback
    }
  },
  setJson(key: string, value: unknown): void {
    try {
      nativeStorage.set(key, JSON.stringify(value))
    } catch {
      // ignore
    }
  },
}
