import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import { LiquidGlassView } from 'nitro-ui-glass'
import {
  TapGestureRecognizer,
  Text,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer'
import { AppScrollView, GlassButton, RemoteImage, TapBox, ThumbImage, useTheme } from '../components/ui'
import { getCookieHeaderForUrl } from '../services/cookiePolicy'
import { getOfflinePageLocalUri } from '../services/downloadManager'
import {
  computeNextZoomScale,
  computeThumbsPerPage,
  findNextMissingThumbIndex,
  getTargetThumbPage,
  getWebtoonPageIndexForOffsetY,
  getWebtoonPageOffsetY,
  inferBatchSizeFromResponse,
  mergeGalleryThumbnails,
  shouldResolvePageIndex,
} from '../services/readerState'
import {
  saveImageToPhotos,
  scrollPrimaryScrollViewToY,
  setKeepScreenAwake,
  shareItem,
  useDuoMetrics,
  useReaderPinchZoom,
  useScrollOffset,
} from '../services/duo'
import {
  fetchGalleryDetail,
  resolveFullImageUrl,
  type GalleryDetail,
  type GalleryPageThumb,
} from '../services/ehApi'
import {
  getCookieHeader,
  setReadProgress,
  updateSettings,
  useAppStore,
} from '../services/store'

function buildSpreadPairs(
  totalPages: number,
  firstPageAlone: boolean,
): Array<[number] | [number, number]> {
  const spreads: Array<[number] | [number, number]> = []
  let i = 0
  if (firstPageAlone && totalPages > 0) {
    spreads.push([0])
    i = 1
  }
  while (i < totalPages) {
    if (i + 1 < totalPages) {
      spreads.push([i, i + 1])
      i += 2
    } else {
      spreads.push([i])
      i += 1
    }
  }
  return spreads
}

function HudPillButton({
  label,
  active,
  accent,
  accentFg,
  onTap,
}: {
  label: string
  active?: boolean
  accent: string
  accentFg: string
  onTap: () => void
}) {
  return (
    <TapBox
      onTap={onTap}
      layout={{
        paddingHorizontal: 12,
        paddingVertical: 7,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      style={{
        cornerRadius: 14,
        background: active ? accent : 'rgba(255, 255, 255, 0.14)',
      }}
    >
      <Text fontSize={12.5} fontWeight="semibold" color={active ? accentFg : '#ffffff'} numberOfLines={1}>
        {label}
      </Text>
    </TapBox>
  )
}

export function ReaderScreen() {
  const theme = useTheme()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const store = useAppStore()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()

  const initialDetail: GalleryDetail = route.params.detail
  const initialIndex: number = route.params.initialIndex ?? 0

  const [detail, setDetail] = useState<GalleryDetail>(initialDetail)
  const [pageIndex, setPageIndex] = useState<number>(initialIndex)
  const [hudVisible, setHudVisible] = useState<boolean>(false)
  const [companionOpen, setCompanionOpen] = useState<boolean>(false)
  const [companionTab, setCompanionTab] = useState<'pages' | 'layout'>('pages')
  const [resolvedUrls, setResolvedUrls] = useState<Record<number, string>>({})
  const [failedIndices, setFailedIndices] = useState<Record<number, boolean>>({})
  const [thumbsPerPage, setThumbsPerPage] = useState<number>(() =>
    computeThumbsPerPage(initialDetail.thumbnails, initialDetail.loadedThumbPages),
  )
  const [thumbRetryNonce, setThumbRetryNonce] = useState<number>(0)
  const [zoomScale, setZoomScale] = useState<number>(1)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [webtoonCount, setWebtoonCount] = useState<number>(Math.max(12, initialIndex + 10))
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loadingIndicesRef = useRef<Set<number>>(new Set())
  const mountedRef = useRef<boolean>(true)
  const suppressScrollSyncUntilRef = useRef<number>(0)
  const prevWebtoonModeRef = useRef<boolean>(false)
  const attemptedThumbPagesRef = useRef<{ key: string; pages: Set<number> }>({
    key: '',
    pages: new Set(),
  })

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2600)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const isWebtoonMode = store.settings.readerMode === 'webtoon' && !duo.horizontalFold
  const isBookMode =
    !isWebtoonMode &&
    duo.isWideLandscape &&
    store.settings.autoBookModeInLandscape &&
    !duo.horizontalFold
  const isRtl = store.settings.readingOrder === 'rtl'
  const firstPageAlone = store.settings.firstPageAlone
  const totalPages = Math.max(detail.pageCount, detail.thumbnails.length)
  const autoPageSec = store.settings.autoPageTurnSeconds || 0

  useReaderPinchZoom(!companionOpen && !duo.horizontalFold, (factor) => {
    setZoomScale((prev) => computeNextZoomScale(prev, factor))
  })

  useEffect(() => {
    if (!isWebtoonMode) {
      if (zoomScale !== 1) setZoomScale(1)
      setFailedIndices((prev) => (Object.keys(prev).length > 0 ? {} : prev))
    }
  }, [pageIndex, isWebtoonMode])

  // Keep screen awake while reading if enabled in Settings
  useEffect(() => {
    setKeepScreenAwake(store.settings.keepScreenAwake)
    return () => {
      setKeepScreenAwake(false)
    }
  }, [store.settings.keepScreenAwake])

  // Close companion drawer automatically if folded closed or rotated to portrait
  useEffect(() => {
    if (!duo.isWideLandscape && companionOpen) {
      setCompanionOpen(false)
    }
  }, [duo.isWideLandscape, companionOpen])

  // Persist reading progress
  useEffect(() => {
    setReadProgress(detail.gid, pageIndex)
  }, [detail.gid, pageIndex])

  // Ensure thumbnails cover the current pageIndex (load extra thumb pages if needed)
  const thumbByIndex = useMemo(() => {
    const map = new Map<number, GalleryPageThumb>()
    for (const t of detail.thumbnails) {
      map.set(t.index, t)
    }
    return map
  }, [detail.thumbnails])

  const webtoonWidth = Math.max(
    240,
    Math.round(duo.width * ((store.settings.readerWidthPercent || 100) / 100)),
  )
  const webtoonPageHeight = Math.round(webtoonWidth * 1.42)
  const webtoonGap = store.settings.readerPageSpacing || 0
  const webtoonItemHeight = Math.round(webtoonPageHeight * zoomScale)

  const jumpToPage = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(Math.max(0, totalPages - 1), nextIndex))
      setPageIndex(clamped)
      if (isWebtoonMode) {
        setWebtoonCount((c) => Math.max(c, Math.min(totalPages, clamped + 6)))
        suppressScrollSyncUntilRef.current = Date.now() + 550
        scrollPrimaryScrollViewToY(getWebtoonPageOffsetY(clamped, webtoonItemHeight, webtoonGap), false)
      }
    },
    [totalPages, isWebtoonMode, webtoonItemHeight, webtoonGap],
  )

  useEffect(() => {
    const enteringWebtoon = isWebtoonMode && !prevWebtoonModeRef.current
    prevWebtoonModeRef.current = isWebtoonMode
    if (enteringWebtoon && pageIndex > 0) {
      setWebtoonCount((c) => Math.max(c, Math.min(totalPages, pageIndex + 6)))
      suppressScrollSyncUntilRef.current = Date.now() + 650
      scrollPrimaryScrollViewToY(getWebtoonPageOffsetY(pageIndex, webtoonItemHeight, webtoonGap), false)
    }
  }, [isWebtoonMode, pageIndex, totalPages, webtoonItemHeight, webtoonGap])

  useScrollOffset(isWebtoonMode && !companionOpen, (offsetY) => {
    if (Date.now() < suppressScrollSyncUntilRef.current) return
    const visibleCount = Math.min(totalPages, webtoonCount)
    const idx = getWebtoonPageIndexForOffsetY(offsetY, webtoonItemHeight, webtoonGap, visibleCount)
    setPageIndex((prev) => (prev === idx ? prev : idx))
  })

  useEffect(() => {
    const targetMissingIndex = findNextMissingThumbIndex(
      thumbByIndex,
      totalPages,
      pageIndex,
      isWebtoonMode,
      webtoonCount,
      failedIndices,
    )
    if (targetMissingIndex === undefined) return
    const targetThumbPage = getTargetThumbPage(targetMissingIndex, thumbsPerPage)
    const attemptKey = `${detail.gid}:${store.settings.useExHentai}:${thumbRetryNonce}`
    if (attemptedThumbPagesRef.current.key !== attemptKey) {
      attemptedThumbPagesRef.current = { key: attemptKey, pages: new Set() }
    }
    if (attemptedThumbPagesRef.current.pages.has(targetThumbPage)) return
    attemptedThumbPagesRef.current.pages.add(targetThumbPage)
    let cancelled = false
    fetchGalleryDetail({
      gid: detail.gid,
      token: detail.token,
      thumbPage: targetThumbPage,
      useEx: store.settings.useExHentai,
      redirectToEhOnFallback: store.settings.redirectToEhOnFallback,
      cookieHeader: getCookieHeader(),
    })
      .then((res) => {
        if (cancelled || !mountedRef.current) return
        const detectedPerPage = inferBatchSizeFromResponse(
          res.thumbnails,
          targetThumbPage,
          thumbsPerPage,
        )
        if (detectedPerPage !== thumbsPerPage) {
          setThumbsPerPage(detectedPerPage)
        }
        setDetail((prev) => mergeGalleryThumbnails(prev, res.thumbnails))
        const containsPage = res.thumbnails.some((t) => t.index === targetMissingIndex)
        if (!containsPage && detectedPerPage === thumbsPerPage) {
          setFailedIndices((prev) =>
            prev[targetMissingIndex] ? prev : { ...prev, [targetMissingIndex]: true },
          )
        }
      })
      .catch(() => {
        if (cancelled || !mountedRef.current) return
        setFailedIndices((prev) =>
          prev[targetMissingIndex] ? prev : { ...prev, [targetMissingIndex]: true },
        )
      })
    return () => {
      cancelled = true
    }
  }, [
    pageIndex,
    isWebtoonMode,
    webtoonCount,
    totalPages,
    thumbByIndex,
    failedIndices,
    detail.gid,
    detail.token,
    thumbsPerPage,
    store.settings.useExHentai,
    store.settings.redirectToEhOnFallback,
    thumbRetryNonce,
  ])

  // Compute current visible page(s)
  const spreads = useMemo(() => buildSpreadPairs(totalPages, firstPageAlone), [totalPages, firstPageAlone])
  const currentSpreadIndex = useMemo(() => {
    const idx = spreads.findIndex((pair) => pair.includes(pageIndex))
    return idx >= 0 ? idx : 0
  }, [spreads, pageIndex])

  const activePages: number[] = useMemo(() => {
    if (!isBookMode) return [pageIndex]
    const pair = spreads[currentSpreadIndex] ?? [pageIndex]
    return [...pair]
  }, [isBookMode, pageIndex, spreads, currentSpreadIndex])

  // Resolve full-resolution URLs (offline-first!) for active pages + configurable preload ahead count
  useEffect(() => {
    const preload = Math.max(1, store.settings.preloadPageCount || 2)
    const targets = new Set<number>([...activePages, pageIndex - 1])
    if (isWebtoonMode) {
      const end = Math.min(totalPages, webtoonCount)
      for (let i = pageIndex; i < end; i += 1) targets.add(i)
      for (let i = 0; i < Math.min(pageIndex, end); i += 1) targets.add(i)
    } else {
      for (let offset = 1; offset <= preload; offset += 1) {
        targets.add(pageIndex + offset)
      }
    }
    for (const idx of targets) {
      if (!shouldResolvePageIndex(idx, totalPages, resolvedUrls, failedIndices, loadingIndicesRef.current)) {
        continue
      }

      const localUri = getOfflinePageLocalUri(detail.gid, idx)
      if (localUri) {
        setResolvedUrls((prev) => ({ ...prev, [idx]: localUri }))
        continue
      }

      const thumb = thumbByIndex.get(idx)
      if (!thumb) continue
      if (thumb.thumbUrl.startsWith('local://')) {
        setResolvedUrls((prev) => ({ ...prev, [idx]: thumb.thumbUrl }))
        continue
      }
      if (!thumb.pageUrl) {
        setFailedIndices((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }))
        continue
      }

      loadingIndicesRef.current.add(idx)
      resolveFullImageUrl(thumb.pageUrl, getCookieHeader())
        .then((imgUrl) => {
          if (!mountedRef.current) return
          setResolvedUrls((prev) => ({ ...prev, [idx]: imgUrl }))
        })
        .catch(() => {
          if (!mountedRef.current) return
          setFailedIndices((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }))
        })
        .finally(() => {
          loadingIndicesRef.current.delete(idx)
        })
    }
  }, [
    activePages,
    pageIndex,
    totalPages,
    thumbByIndex,
    resolvedUrls,
    failedIndices,
    store.settings.preloadPageCount,
    isWebtoonMode,
    webtoonCount,
    detail.gid,
  ])

  const retryFailedPage = useCallback(
    (idx: number) => {
      setFailedIndices((prev) => {
        if (!prev[idx]) return prev
        const next = { ...prev }
        delete next[idx]
        return next
      })
      if (!thumbByIndex.has(idx)) {
        attemptedThumbPagesRef.current = { key: '', pages: new Set() }
        setThumbRetryNonce((n) => n + 1)
      }
    },
    [thumbByIndex],
  )

  const goNext = useCallback(() => {
    if (isBookMode) {
      const nextSpread = spreads[currentSpreadIndex + 1]
      if (nextSpread) setPageIndex(nextSpread[0])
    } else if (pageIndex + 1 < totalPages) {
      jumpToPage(pageIndex + 1)
    }
  }, [isBookMode, spreads, currentSpreadIndex, pageIndex, totalPages, jumpToPage])

  const goPrev = useCallback(() => {
    if (isBookMode) {
      const prevSpread = spreads[currentSpreadIndex - 1]
      if (prevSpread) setPageIndex(prevSpread[0])
    } else if (pageIndex > 0) {
      jumpToPage(pageIndex - 1)
    }
  }, [isBookMode, spreads, currentSpreadIndex, pageIndex, jumpToPage])

  // Auto-Page Turning timer
  useEffect(() => {
    if (autoPageSec <= 0 || hudVisible || companionOpen || isWebtoonMode || zoomScale > 1.05) {
      return
    }
    const timer = setInterval(() => {
      goNext()
    }, autoPageSec * 1000)
    return () => clearInterval(timer)
  }, [autoPageSec, hudVisible, companionOpen, isWebtoonMode, zoomScale, goNext])

  const handleSaveCurrentPage = useCallback(async () => {
    const url = resolvedUrls[pageIndex]
    if (!url) {
      showToast('Page is still loading...')
      return
    }
    showToast('Saving to Photos...')
    const result = await saveImageToPhotos(url, getCookieHeaderForUrl(url, getCookieHeader()))
    showToast(result)
  }, [resolvedUrls, pageIndex, showToast])

  const handleShareCurrentPage = useCallback(() => {
    const url = resolvedUrls[pageIndex] ?? thumbByIndex.get(pageIndex)?.pageUrl ?? detail.url
    shareItem(url, url.startsWith('local://'))
  }, [resolvedUrls, pageIndex, thumbByIndex, detail.url])

  const handleReloadOriginal = useCallback(async () => {
    const thumb = thumbByIndex.get(pageIndex)
    if (!thumb) {
      showToast('Page metadata unavailable.')
      return
    }
    showToast('Loading original resolution...')
    retryFailedPage(pageIndex)
    try {
      const origUrl = await resolveFullImageUrl(thumb.pageUrl, getCookieHeader(), {
        loadOriginal: true,
        forceReload: true,
      })
      setResolvedUrls((prev) => ({ ...prev, [pageIndex]: origUrl }))
      showToast('Reloaded original image.')
    } catch (e) {
      showToast(`Reload failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }, [thumbByIndex, pageIndex, showToast, retryFailedPage])

  const cycleZoom = useCallback(() => {
    setZoomScale((prev) => {
      if (prev < 1.3) return 1.5
      if (prev < 1.8) return 2
      if (prev < 2.5) return 3
      return 1
    })
  }, [])

  const cycleAutoPageTurn = useCallback(() => {
    const steps = [0, 3, 5, 8, 12]
    const idx = steps.indexOf(autoPageSec)
    const next = steps[(idx + 1) % steps.length]
    updateSettings({ autoPageTurnSeconds: next })
    showToast(next > 0 ? `Auto-page turn: every ${next}s` : 'Auto-page turn: Off')
  }, [autoPageSec, showToast])

  const tapPreset = store.settings.tapZonePreset || (store.settings.invertTapZones ? 'inverted' : 'standard')
  const effectiveRtl = tapPreset === 'inverted' ? !isRtl : isRtl

  const onTapLeftZone = useCallback(() => {
    if (companionOpen) {
      setCompanionOpen(false)
      return
    }
    if (tapPreset === 'leftHanded') {
      goNext()
      return
    }
    if (tapPreset === 'rightHanded') {
      goPrev()
      return
    }
    if (effectiveRtl) goNext()
    else goPrev()
  }, [companionOpen, tapPreset, effectiveRtl, goNext, goPrev])

  const onTapRightZone = useCallback(() => {
    if (companionOpen) {
      setCompanionOpen(false)
      return
    }
    if (tapPreset === 'leftHanded') {
      goPrev()
      return
    }
    if (tapPreset === 'rightHanded') {
      goNext()
      return
    }
    if (effectiveRtl) goPrev()
    else goNext()
  }, [companionOpen, tapPreset, effectiveRtl, goPrev, goNext])

  const onTapCenterZone = useCallback(() => {
    if (companionOpen) {
      setCompanionOpen(false)
      return
    }
    setHudVisible((v) => !v)
  }, [companionOpen])

  const onDoubleTapZoom = useCallback(() => {
    if (companionOpen) return
    setZoomScale((prev) => (prev > 1.1 ? 1 : 2))
  }, [companionOpen])

  const leftZoneGestures = useMemo(() => {
    const g = new TapGestureRecognizer()
    g.onTap = onTapLeftZone
    return [g]
  }, [onTapLeftZone])

  const centerZoneGestures = useMemo(() => {
    const single = new TapGestureRecognizer()
    single.onTap = onTapCenterZone
    const dbl = new TapGestureRecognizer()
    dbl.numberOfTapsRequired = 2
    dbl.onTap = onDoubleTapZoom
    return [dbl, single]
  }, [onTapCenterZone, onDoubleTapZoom])

  const rightZoneGestures = useMemo(() => {
    const g = new TapGestureRecognizer()
    g.onTap = onTapRightZone
    return [g]
  }, [onTapRightZone])

  const pageLabel =
    activePages.length === 2
      ? isRtl
        ? `${activePages[1] + 1}–${activePages[0] + 1} / ${totalPages}`
        : `${activePages[0] + 1}–${activePages[1] + 1} / ${totalPages}`
      : `${pageIndex + 1} / ${totalPages}`

  const renderPageSlot = (idx: number | undefined, width: number, height: number, align: 'flex-start' | 'center' | 'flex-end') => {
    if (idx === undefined) {
      return <View layout={{ width, height }} style={{ background: '#050608' }} />
    }
    const widthScale = Math.max(0.7, Math.min(1, (store.settings.readerWidthPercent || 100) / 100))
    const pad = Math.max(0, Math.floor((store.settings.readerPageSpacing || 0) / 2))
    const innerW = Math.max(120, Math.floor((width - pad * 2) * widthScale))
    const innerH = Math.max(120, height - pad * 2)
    const resolvedUrl = resolvedUrls[idx]
    const thumb = thumbByIndex.get(idx)
    const missingOffline = Boolean(thumb && !thumb.pageUrl && !thumb.thumbUrl)
    return (
      <View
        layout={{ width, height, padding: pad, alignItems: align, justifyContent: 'center' }}
        style={{ background: '#050608' }}
      >
        {resolvedUrl ? (
          <RemoteImage
            url={resolvedUrl}
            resizeMode="contain"
            decodeSize="original"
            layout={{ width: innerW, height: innerH }}
            style={{ background: '#050608' }}
          />
        ) : thumb && thumb.thumbUrl ? (
          <ThumbImage
            thumb={thumb}
            resizeMode="contain"
            layout={{ width: innerW, height: innerH }}
            style={{ background: '#050608' }}
          />
        ) : (
          <Text fontSize={13} color="#8c94a3">
            {missingOffline
              ? `Page ${idx + 1} not downloaded`
              : failedIndices[idx]
                ? `Failed to load page ${idx + 1}`
                : `Loading page ${idx + 1}...`}
          </Text>
        )}
      </View>
    )
  }

  // ===== POSE 1: Inner Portrait Half-Folded (Tabletop L-Fold Deck) =====
  if (duo.horizontalFold) {
    const topH = Math.max(200, Math.floor(duo.horizontalFold.top))
    const foldH = Math.max(16, Math.floor(duo.horizontalFold.height))
    return (
      <View layout={{ flex: 1, flexDirection: 'column' }} style={{ background: '#050608' }}>
        <View layout={{ height: topH, width: duo.width }}>
          {renderPageSlot(pageIndex, duo.width, topH, 'center')}
        </View>
        <View layout={{ height: foldH }} style={{ background: '#000000' }} />
        <View
          layout={{
            flex: 1,
            padding: 16,
            paddingBottom: Math.max(16, insets.bottom),
            gap: 12,
          }}
          style={{ background: '#111319' }}
        >
          <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <GlassButton label="Back" darkForce onTap={() => navigation.goBack()} />
            <View layout={{ flex: 1, alignItems: 'center' }}>
              <Text fontSize={13} fontWeight="bold" color="#f2f4f8" numberOfLines={1}>
                {detail.title}
              </Text>
              <Text fontSize={11.5} color="#98a1b2">
                Tabletop Deck · {pageLabel}
              </Text>
            </View>
            <GlassButton
              label={isRtl ? 'RTL' : 'LTR'}
              darkForce
              onTap={() => updateSettings({ readingOrder: isRtl ? 'ltr' : 'rtl' })}
            />
          </View>

          <View layout={{ flex: 1, flexDirection: 'row', gap: 12 }}>
            <TapBox
              onTap={goPrev}
              layout={{ flex: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 1 }}
              style={{ cornerRadius: 16, background: '#1c202a', borderColor: '#2f3545' }}
            >
              <Text fontSize={16} fontWeight="bold" color="#dce2ee">
                ← Prev Page
              </Text>
            </TapBox>
            <TapBox
              onTap={goNext}
              layout={{ flex: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 1 }}
              style={{ cornerRadius: 16, background: '#1d2d4d', borderColor: '#4a6db0' }}
            >
              <Text fontSize={16} fontWeight="bold" color="#eef4ff">
                Next Page →
              </Text>
            </TapBox>
          </View>
        </View>
      </View>
    )
  }

  // ===== POSE 2: Open Landscape Book Spread (Flat or Half-Open) vs Single-Page Portrait/Outer =====
  const leftW = duo.verticalFold ? Math.floor(duo.verticalFold.left) : Math.floor(duo.width / 2)
  const foldW = duo.verticalFold ? Math.floor(duo.verticalFold.width) : 0
  const rightW = Math.max(120, Math.floor(duo.width - leftW - foldW))

  let leftPageIdx: number | undefined
  let rightPageIdx: number | undefined
  if (isBookMode) {
    if (activePages.length === 2) {
      if (isRtl) {
        leftPageIdx = activePages[1]
        rightPageIdx = activePages[0]
      } else {
        leftPageIdx = activePages[0]
        rightPageIdx = activePages[1]
      }
    } else {
      // Single page (cover or last odd page) leans on the side read first
      if (isRtl) {
        rightPageIdx = activePages[0]
      } else {
        leftPageIdx = activePages[0]
      }
    }
  }

  const hudBg = 'rgba(14, 16, 22, 0.84)'
  const isZoomed = zoomScale > 1.05
  const tapEdgeFlex = tapPreset === 'edgesOnly' ? 2 : 3
  const tapCenterFlex = tapPreset === 'edgesOnly' ? 6 : 4

  const renderMainStage = () => {
    if (isWebtoonMode) {
      const visibleCount = Math.min(totalPages, webtoonCount)
      const indices = Array.from({ length: visibleCount }, (_, i) => i)
      return (
        <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
          <View
            layout={{
              alignItems: 'center',
              paddingTop: insets.top,
              paddingBottom: insets.bottom + 48,
              gap: store.settings.readerPageSpacing || 0,
            }}
          >
            {indices.map((idx) => {
              const url = resolvedUrls[idx]
              const thumb = thumbByIndex.get(idx)
              const missingOffline = Boolean(thumb && !thumb.pageUrl && !thumb.thumbUrl)
              return (
                <TapBox
                  key={idx}
                  onTap={() => {
                    if (!url && failedIndices[idx] && !missingOffline) {
                      retryFailedPage(idx)
                      return
                    }
                    setPageIndex(idx)
                    setHudVisible((v) => !v)
                  }}
                  layout={{
                    width: Math.round(webtoonWidth * zoomScale),
                    height: webtoonItemHeight,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {url ? (
                    <RemoteImage
                      url={url}
                      resizeMode="contain"
                      decodeSize="original"
                      layout={{
                        width: Math.round(webtoonWidth * zoomScale),
                        height: webtoonItemHeight,
                      }}
                      style={{ background: '#050608' }}
                    />
                  ) : (
                    <Text fontSize={13} color="#7d8594">
                      {missingOffline
                        ? `Page ${idx + 1} not downloaded`
                        : failedIndices[idx]
                          ? `Failed to load page ${idx + 1} · Tap to retry`
                          : `Loading page ${idx + 1}...`}
                    </Text>
                  )}
                </TapBox>
              )
            })}
            {visibleCount < totalPages ? (
              <View layout={{ paddingVertical: 18 }}>
                <GlassButton
                  label={`Load More Pages (${visibleCount}/${totalPages})`}
                  active
                  darkForce
                  onTap={() => setWebtoonCount((c) => Math.min(totalPages, c + 12))}
                />
              </View>
            ) : null}
          </View>
        </AppScrollView>
      )
    }

    if (isZoomed) {
      const zoomedW = Math.round(duo.width * zoomScale)
      const zoomedH = Math.round(duo.height * zoomScale)
      const zLeftW = Math.round(leftW * zoomScale)
      const zRightW = Math.round(rightW * zoomScale)
      return (
        <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
          <View
            layout={{ width: zoomedW, height: zoomedH, flexDirection: 'row' }}
            gestureRecognizers={centerZoneGestures}
          >
            {isBookMode ? (
              <>
                {renderPageSlot(leftPageIdx, zLeftW, zoomedH, 'flex-end')}
                {foldW > 0 ? <View layout={{ width: foldW }} style={{ background: '#000000' }} /> : null}
                {renderPageSlot(rightPageIdx, zRightW, zoomedH, 'flex-start')}
              </>
            ) : (
              renderPageSlot(pageIndex, zoomedW, zoomedH, 'center')
            )}
          </View>
        </AppScrollView>
      )
    }

    return isBookMode ? (
      <View layout={{ flex: 1, flexDirection: 'row' }}>
        {renderPageSlot(leftPageIdx, leftW, duo.height, 'flex-end')}
        {foldW > 0 ? <View layout={{ width: foldW }} style={{ background: '#000000' }} /> : null}
        {renderPageSlot(rightPageIdx, rightW, duo.height, 'flex-start')}
      </View>
    ) : (
      renderPageSlot(pageIndex, duo.width, duo.height, 'center')
    )
  }

  return (
    <View layout={{ flex: 1, position: 'relative' }} style={{ background: '#050608' }}>
      {/* Main Image Surface */}
      {renderMainStage()}

      {/* Three-column Tap Gesture Zones (disabled while zoomed or in webtoon scroll) */}
      {!companionOpen && !isZoomed && !isWebtoonMode ? (
        <View
          layout={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            flexDirection: 'row',
          }}
        >
          <View layout={{ flex: tapEdgeFlex }} gestureRecognizers={leftZoneGestures} />
          <View layout={{ flex: tapCenterFlex }} gestureRecognizers={centerZoneGestures} />
          <View layout={{ flex: tapEdgeFlex }} gestureRecognizers={rightZoneGestures} />
        </View>
      ) : null}

      {!companionOpen &&
      !isWebtoonMode &&
      failedIndices[pageIndex] &&
      !resolvedUrls[pageIndex] &&
      !(thumbByIndex.get(pageIndex) && !thumbByIndex.get(pageIndex)?.pageUrl && !thumbByIndex.get(pageIndex)?.thumbUrl) ? (
        <TapBox
          onTap={() => retryFailedPage(pageIndex)}
          layout={{
            position: 'absolute',
            bottom: Math.max(24, insets.bottom + 18),
            alignSelf: 'center',
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
          style={{ cornerRadius: 14, background: hudBg }}
        >
          <Text fontSize={12.5} fontWeight="bold" color="#ffffff">
            {`Retry Page ${pageIndex + 1}`}
          </Text>
        </TapBox>
      ) : null}

      {/* Floating Reset Zoom pill when zoomed */}
      {isZoomed ? (
        <TapBox
          onTap={() => setZoomScale(1)}
          layout={{
            position: 'absolute',
            top: Math.max(14, insets.top + 8),
            right: Math.max(14, insets.right + 10),
            paddingHorizontal: 12,
            paddingVertical: 7,
          }}
          style={{ cornerRadius: 14, background: hudBg }}
        >
          <Text fontSize={12.5} fontWeight="bold" color="#ffffff">
            {`${zoomScale.toFixed(1)}× · Reset`}
          </Text>
        </TapBox>
      ) : null}

      {/* Floating toast notification */}
      {toastMsg ? (
        <View
          layout={{
            position: 'absolute',
            top: Math.max(66, insets.top + 60),
            left: 24,
            right: 24,
            alignItems: 'center',
          }}
        >
          <View
            layout={{ paddingHorizontal: 14, paddingVertical: 8 }}
            style={{ cornerRadius: 12, background: 'rgba(14, 16, 22, 0.92)' }}
          >
            <Text fontSize={12.5} fontWeight="semibold" color="#ffffff">
              {toastMsg}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Minimal unobtrusive page badge when HUD & Companion are closed */}
      {store.settings.showReaderStatusBar && !hudVisible && !companionOpen ? (
        <View
          layout={{
            position: 'absolute',
            right: Math.max(14, insets.right + 8),
            bottom: Math.max(10, insets.bottom + 4),
            paddingHorizontal: 9,
            paddingVertical: 3,
          }}
          style={{ cornerRadius: 8, background: 'rgba(10, 12, 16, 0.72)' }}
        >
          <Text fontSize={11} fontWeight="semibold" color="#e5e9f2">
            {`${pageLabel} · ${isWebtoonMode ? 'Webtoon' : isBookMode ? (isRtl ? 'Book RTL' : 'Book LTR') : 'Single'}${autoPageSec > 0 ? ` · Auto ${autoPageSec}s` : ''}`}
          </Text>
        </View>
      ) : null}

      {/* Liquid Glass Light HUD (Split around center fold in wide landscape; clean top/bottom in portrait) */}
      {hudVisible && !companionOpen ? (
        duo.isWideLandscape ? (
          <>
            {/* Top-left smoked glass title capsule (strictly clear of fold) */}
            <LiquidGlassView
              layout={{
                position: 'absolute',
                top: Math.max(14, insets.top + 8),
                left: Math.max(14, insets.left + 8),
                width: Math.max(220, leftW - Math.max(14, insets.left + 8) - 12),
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 10,
                paddingVertical: 8,
                gap: 8,
              }}
              style={{ cornerRadius: 18, background: hudBg }}
            >
              <HudPillButton label="‹ Back" accent={theme.accent} accentFg={theme.accentFg} onTap={() => navigation.goBack()} />
              <Text fontSize={13} fontWeight="semibold" color="#ffffff" numberOfLines={1} layout={{ flex: 1 }}>
                {detail.title}
              </Text>
              <Text fontSize={12} fontWeight="bold" color="#8ab4ff">
                {pageLabel}
              </Text>
            </LiquidGlassView>

            {/* Top-right smoked glass image tools capsule (Save, Share, Original, Zoom, Auto) */}
            <LiquidGlassView
              layout={{
                position: 'absolute',
                top: Math.max(14, insets.top + 8),
                left: leftW + foldW + 12,
                right: Math.max(14, insets.right + 10),
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-evenly',
                paddingHorizontal: 8,
                paddingVertical: 8,
                gap: 5,
              }}
              style={{ cornerRadius: 18, background: hudBg }}
            >
              <HudPillButton
                label={zoomScale > 1 ? `${zoomScale.toFixed(1)}×` : 'Zoom'}
                active={zoomScale > 1}
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={cycleZoom}
              />
              <HudPillButton
                label={autoPageSec > 0 ? `Auto ${autoPageSec}s` : 'Auto'}
                active={autoPageSec > 0}
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={cycleAutoPageTurn}
              />
              <HudPillButton
                label="Orig"
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={handleReloadOriginal}
              />
              <HudPillButton
                label="Save"
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={handleSaveCurrentPage}
              />
              <HudPillButton
                label="Share"
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={handleShareCurrentPage}
              />
            </LiquidGlassView>

            {/* Bottom-left smoked glass navigation capsule */}
            <LiquidGlassView
              layout={{
                position: 'absolute',
                left: Math.max(14, insets.left + 8),
                bottom: Math.max(16, insets.bottom + 8),
                width: Math.max(220, leftW - Math.max(14, insets.left + 8) - 12),
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 10,
                paddingVertical: 8,
                gap: 6,
              }}
              style={{ cornerRadius: 18, background: hudBg }}
            >
              <HudPillButton label="-10" accent={theme.accent} accentFg={theme.accentFg} onTap={() => jumpToPage(pageIndex - 10)} />
              <HudPillButton label="‹ Prev" accent={theme.accent} accentFg={theme.accentFg} onTap={goPrev} />
              <HudPillButton label="Next ›" accent={theme.accent} accentFg={theme.accentFg} onTap={goNext} />
              <HudPillButton label="+10" accent={theme.accent} accentFg={theme.accentFg} onTap={() => jumpToPage(pageIndex + 10)} />
            </LiquidGlassView>

            {/* Bottom-right smoked glass quick switches capsule */}
            <LiquidGlassView
              layout={{
                position: 'absolute',
                left: leftW + foldW + 12,
                right: Math.max(14, insets.right + 10),
                bottom: Math.max(16, insets.bottom + 8),
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-evenly',
                paddingHorizontal: 8,
                paddingVertical: 8,
                gap: 5,
              }}
              style={{ cornerRadius: 18, background: hudBg }}
            >
              <HudPillButton
                label={isWebtoonMode ? 'Webtoon' : 'Paged'}
                active={isWebtoonMode}
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={() => updateSettings({ readerMode: isWebtoonMode ? 'paged' : 'webtoon' })}
              />
              {isBookMode ? (
                <HudPillButton
                  label="±1"
                  active={firstPageAlone}
                  accent={theme.accent}
                  accentFg={theme.accentFg}
                  onTap={() => updateSettings({ firstPageAlone: !firstPageAlone })}
                />
              ) : null}
              <HudPillButton
                label={isRtl ? 'RTL' : 'LTR'}
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={() => updateSettings({ readingOrder: isRtl ? 'ltr' : 'rtl' })}
              />
              <HudPillButton
                label="Pages"
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={() => {
                  setHudVisible(false)
                  setCompanionTab('pages')
                  setCompanionOpen(true)
                }}
              />
              <HudPillButton
                label="Layout"
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={() => {
                  setHudVisible(false)
                  setCompanionTab('layout')
                  setCompanionOpen(true)
                }}
              />
            </LiquidGlassView>
          </>
        ) : (
          /* Standard Portrait / Outer Display HUD */
          <>
            <LiquidGlassView
              layout={{
                position: 'absolute',
                top: Math.max(14, insets.top + 8),
                left: Math.max(12, insets.left + 8),
                right: Math.max(12, insets.right + 8),
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 10,
                paddingVertical: 8,
                gap: 8,
              }}
              style={{ cornerRadius: 18, background: hudBg }}
            >
              <HudPillButton label="‹ Back" accent={theme.accent} accentFg={theme.accentFg} onTap={() => navigation.goBack()} />
              <Text fontSize={13} fontWeight="semibold" color="#ffffff" numberOfLines={1} layout={{ flex: 1 }}>
                {detail.title}
              </Text>
              <Text fontSize={12} fontWeight="bold" color="#8ab4ff">
                {pageLabel}
              </Text>
            </LiquidGlassView>

            <LiquidGlassView
              layout={{
                position: 'absolute',
                left: Math.max(12, insets.left + 8),
                right: Math.max(12, insets.right + 8),
                bottom: Math.max(16, insets.bottom + 8),
                paddingHorizontal: 10,
                paddingVertical: 8,
                gap: 8,
              }}
              style={{ cornerRadius: 18, background: hudBg }}
            >
              <View layout={{ flexDirection: 'row', justifyContent: 'space-evenly', gap: 5 }}>
                <HudPillButton
                  label={zoomScale > 1 ? `${zoomScale.toFixed(1)}×` : 'Zoom'}
                  active={zoomScale > 1}
                  accent={theme.accent}
                  accentFg={theme.accentFg}
                  onTap={cycleZoom}
                />
                <HudPillButton
                  label={isWebtoonMode ? 'Webtoon' : 'Paged'}
                  active={isWebtoonMode}
                  accent={theme.accent}
                  accentFg={theme.accentFg}
                  onTap={() => updateSettings({ readerMode: isWebtoonMode ? 'paged' : 'webtoon' })}
                />
                <HudPillButton
                  label={autoPageSec > 0 ? `${autoPageSec}s` : 'Auto'}
                  active={autoPageSec > 0}
                  accent={theme.accent}
                  accentFg={theme.accentFg}
                  onTap={cycleAutoPageTurn}
                />
                <HudPillButton label="Orig" accent={theme.accent} accentFg={theme.accentFg} onTap={handleReloadOriginal} />
                <HudPillButton label="Save" accent={theme.accent} accentFg={theme.accentFg} onTap={handleSaveCurrentPage} />
                <HudPillButton label="Share" accent={theme.accent} accentFg={theme.accentFg} onTap={handleShareCurrentPage} />
              </View>
              <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <HudPillButton label="‹ Prev" accent={theme.accent} accentFg={theme.accentFg} onTap={goPrev} />
                <HudPillButton
                  label={isRtl ? 'RTL' : 'LTR'}
                  accent={theme.accent}
                  accentFg={theme.accentFg}
                  onTap={() => updateSettings({ readingOrder: isRtl ? 'ltr' : 'rtl' })}
                />
                <HudPillButton label="Next ›" accent={theme.accent} accentFg={theme.accentFg} onTap={goNext} />
              </View>
            </LiquidGlassView>
          </>
        )
      ) : null}

      {/* Split Companion Drawer (Left half clear of fold; right half keeps page visible & taps dismiss) */}
      {companionOpen && duo.isWideLandscape ? (
        <>
          <TapBox
            onTap={() => setCompanionOpen(false)}
            layout={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: leftW + foldW,
              right: 0,
            }}
          />
          <View
            layout={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: leftW,
              paddingTop: Math.max(14, insets.top + 8),
              paddingLeft: Math.max(14, insets.left + 8),
              paddingRight: 14,
              paddingBottom: Math.max(14, insets.bottom + 8),
              gap: 10,
            }}
            style={{ background: 'rgba(14, 16, 22, 0.96)' }}
          >
            <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View layout={{ flex: 1 }}>
                <Text fontSize={14} fontWeight="bold" color="#f2f4f8" numberOfLines={1}>
                  {detail.title}
                </Text>
                <Text fontSize={11.5} color="#98a1b2">
                  {pageLabel} · {isBookMode ? 'Two-Page Book' : 'Single Page'}
                </Text>
              </View>
              <GlassButton label="Spread" active darkForce onTap={() => setCompanionOpen(false)} />
            </View>

            {/* Segmented Companion Tabs */}
            <View
              layout={{ flexDirection: 'row', padding: 3, gap: 4 }}
              style={{ background: '#1d212b', cornerRadius: 10 }}
            >
              <TapBox
                onTap={() => setCompanionTab('pages')}
                layout={{ flex: 1, paddingVertical: 7, alignItems: 'center' }}
                style={{ cornerRadius: 8, background: companionTab === 'pages' ? '#2c3345' : 'transparent' }}
              >
                <Text fontSize={12} fontWeight="semibold" color="#f2f4f8">
                  {`Pages (${detail.thumbnails.length}/${totalPages})`}
                </Text>
              </TapBox>
              <TapBox
                onTap={() => setCompanionTab('layout')}
                layout={{ flex: 1, paddingVertical: 7, alignItems: 'center' }}
                style={{ cornerRadius: 8, background: companionTab === 'layout' ? '#2c3345' : 'transparent' }}
              >
                <Text fontSize={12} fontWeight="semibold" color="#f2f4f8">
                  Layout
                </Text>
              </TapBox>
            </View>

            <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
              {companionTab === 'pages' ? (
                <View layout={{ gap: 10, paddingBottom: 20 }}>
                  {(() => {
                    const cols = 3
                    const gap = 8
                    const cellW = Math.max(70, Math.floor((leftW - 36 - gap * (cols - 1)) / cols))
                    const cellH = Math.round(cellW * 1.4)
                    const rows: GalleryPageThumb[][] = []
                    for (let i = 0; i < detail.thumbnails.length; i += cols) {
                      rows.push(detail.thumbnails.slice(i, i + cols))
                    }
                    return rows.map((row, rIdx) => (
                      <View key={rIdx} layout={{ flexDirection: 'row', gap }}>
                        {row.map((t) => {
                          const selected = activePages.includes(t.index)
                          return (
                            <TapBox
                              key={t.index}
                              onTap={() => {
                                jumpToPage(t.index)
                                setCompanionOpen(false)
                              }}
                              layout={{ width: cellW, alignItems: 'center', gap: 4 }}
                            >
                              <View
                                layout={{
                                  width: cellW,
                                  height: cellH,
                                  overflow: 'hidden',
                                  borderWidth: selected ? 2 : 1,
                                }}
                                style={{
                                  cornerRadius: 8,
                                  borderColor: selected ? theme.accent : '#2c3140',
                                }}
                              >
                                <ThumbImage thumb={t} layout={{ width: cellW, height: cellH }} />
                              </View>
                              <Text
                                fontSize={11}
                                fontWeight={selected ? 'bold' : 'regular'}
                                color={selected ? theme.accent : '#98a1b2'}
                              >
                                {String(t.index + 1)}
                              </Text>
                            </TapBox>
                          )
                        })}
                      </View>
                    ))
                  })()}
                </View>
              ) : (
                <View layout={{ gap: 10, paddingTop: 4 }}>
                  <TapBox
                    onTap={() => updateSettings({ autoBookModeInLandscape: !store.settings.autoBookModeInLandscape })}
                    layout={{ padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                    style={{ cornerRadius: 12, background: '#1a1e28' }}
                  >
                    <View layout={{ flex: 1 }}>
                      <Text fontSize={13.5} fontWeight="semibold" color="#f2f4f8">
                        Two-Page Book in Landscape
                      </Text>
                      <Text fontSize={11.5} color="#98a1b2">
                        Portrait stays single-page automatically
                      </Text>
                    </View>
                    <Text fontSize={13} fontWeight="bold" color={store.settings.autoBookModeInLandscape ? theme.accent : '#737985'}>
                      {store.settings.autoBookModeInLandscape ? 'ON' : 'OFF'}
                    </Text>
                  </TapBox>

                  <TapBox
                    onTap={() => updateSettings({ readingOrder: isRtl ? 'ltr' : 'rtl' })}
                    layout={{ padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                    style={{ cornerRadius: 12, background: '#1a1e28' }}
                  >
                    <Text fontSize={13.5} fontWeight="semibold" color="#f2f4f8">
                      Reading Direction
                    </Text>
                    <Text fontSize={13} fontWeight="bold" color={theme.accent}>
                      {isRtl ? 'Right to Left (Manga)' : 'Left to Right'}
                    </Text>
                  </TapBox>

                  <TapBox
                    onTap={() => updateSettings({ firstPageAlone: !firstPageAlone })}
                    layout={{ padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                    style={{ cornerRadius: 12, background: '#1a1e28' }}
                  >
                    <View layout={{ flex: 1 }}>
                      <Text fontSize={13.5} fontWeight="semibold" color="#f2f4f8">
                        First Page Alone (±1 Shift)
                      </Text>
                      <Text fontSize={11.5} color="#98a1b2">
                        Toggle to fix misaligned two-page spreads
                      </Text>
                    </View>
                    <Text fontSize={13} fontWeight="bold" color={firstPageAlone ? theme.accent : '#737985'}>
                      {firstPageAlone ? 'ON' : 'OFF'}
                    </Text>
                  </TapBox>
                </View>
              )}
            </AppScrollView>
          </View>
        </>
      ) : null}
    </View>
  )
}
