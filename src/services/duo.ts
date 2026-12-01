import { useEffect, useState } from 'react'
import { DuoFold, type FoldRect, type ScreenMetrics } from 'app-duofold'

const nativeDuo = new DuoFold()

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
