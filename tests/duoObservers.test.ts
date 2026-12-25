import { beforeEach, describe, expect, mock, test } from 'bun:test'

let activeDirCb: ((dir: string) => void) | null = null
let activeEndCb: (() => void) | null = null
let dirStartCount = 0
let dirStopCount = 0
let endStartCount = 0
let endStopCount = 0

function installMocks() {
  activeDirCb = null
  activeEndCb = null
  dirStartCount = 0
  dirStopCount = 0
  endStartCount = 0
  endStopCount = 0

  mock.module('app-duofold', () => ({
    DuoFold: class {
      getMetrics() {
        return { width: 400, height: 800, scale: 3, hasVerticalBar: false, folds: [] }
      }
      startScrollDirectionObserver(cb: (dir: string) => void) {
        dirStartCount += 1
        activeDirCb = cb
      }
      stopScrollDirectionObserver() {
        dirStopCount += 1
        activeDirCb = null
      }
      startScrollEndObserver(cb: () => void) {
        endStartCount += 1
        activeEndCb = cb
      }
      stopScrollEndObserver() {
        endStopCount += 1
        activeEndCb = null
      }
    },
  }))
}

installMocks()
const duo = await import('../src/services/duo')

describe('scroll observer stack survives stacked BrowseScreens (A8, B8)', () => {
  beforeEach(installMocks)

  test('popping a second scroll observer restores the first instead of clearing native callbacks', () => {
    const events1: string[] = []
    const events2: string[] = []

    const unsub1 = (duo as any).subscribeScrollDirection((d: string) => events1.push(d))
    expect(dirStartCount).toBe(1)

    const unsub2 = (duo as any).subscribeScrollDirection((d: string) => events2.push(d))
    expect(dirStartCount).toBe(2)

    activeDirCb?.('down')
    expect(events2).toEqual(['down'])
    expect(events1).toEqual([])

    unsub2()
    expect(dirStopCount).toBe(0)
    expect(activeDirCb).not.toBeNull()

    activeDirCb?.('up')
    expect(events1).toEqual(['up'])

    unsub1()
    expect(dirStopCount).toBe(1)
    expect(activeDirCb).toBeNull()
  })

  test('popping a second scroll-end observer out-of-order does not kill the active first observer', () => {
    let calls1 = 0
    let calls2 = 0

    const unsub2 = (duo as any).subscribeScrollNearBottom(() => {
      calls2 += 1
    })
    const unsub1 = (duo as any).subscribeScrollNearBottom(() => {
      calls1 += 1
    })

    unsub2()
    expect(endStopCount).toBe(0)
    expect(activeEndCb).not.toBeNull()

    activeEndCb?.()
    expect(calls1).toBe(1)
    expect(calls2).toBe(0)

    unsub1()
    expect(endStopCount).toBe(1)
    expect(activeEndCb).toBeNull()
  })
})
