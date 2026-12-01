import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/DuoFold'

export interface FoldRect {
  left: number
  top: number
  width: number
  height: number
}

export interface ScreenMetrics {
  width: number
  height: number
  scale: number
  hasVerticalBar: boolean
  folds: FoldRect[]
}

@iOS({ language: 'swift', implementation: { className: 'HybridDuoFold' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridDuoFold' } })
export declare class DuoFold extends HybridObject {
  public constructor()
  getMetrics(): ScreenMetrics
  startObserving(onChange: (metrics: ScreenMetrics) => void): void
  stopObserving(): void
  getStorage(key: string): string | undefined
  setStorage(key: string, value: string): void
  removeStorage(key: string): void
}
