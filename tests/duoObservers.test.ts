import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { resetNativeMockHandlers, setNativeMockHandlers } from './helpers/mockNative'

const duo = await import('../src/services/duo')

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

  setNativeMockHandlers({
    startScrollDirectionObserver: (cb) => {
      dirStartCount += 1
      activeDirCb = cb
    },
    stopScrollDirectionObserver: () => {
      dirStopCount += 1
      activeDirCb = null
    },
    startScrollEndObserver: (cb) => {
      endStartCount += 1
      activeEndCb = cb
    },
    stopScrollEndObserver: () => {
      endStopCount += 1
      activeEndCb = null
    },
  })
}

describe('scroll observer stack survives stacked BrowseScreens (A8, B8)', () => {
  beforeEach(installMocks)
  afterEach(resetNativeMockHandlers)

  test('popping a second scroll observer restores the first instead of clearing native callbacks', () => {
    const events1: string[] = []
    const events2: string[] = []

    const unsub1 = duo.subscribeScrollDirection((d) => events1.push(d))
    expect(dirStartCount).toBe(1)

    const unsub2 = duo.subscribeScrollDirection((d) => events2.push(d))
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

    const unsub2 = duo.subscribeScrollNearBottom(() => {
      calls2 += 1
    })
    const unsub1 = duo.subscribeScrollNearBottom(() => {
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
