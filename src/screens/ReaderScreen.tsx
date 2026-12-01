import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import { isLiquidGlassSupported, LiquidGlassView } from 'nitro-ui-glass'
import {
  TapGestureRecognizer,
  Text,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer'
import { AppScrollView, GlassButton, RemoteImage, TapBox, ThumbImage, useTheme } from '../components/ui'
import { setKeepScreenAwake, useDuoMetrics } from '../services/duo'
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
  const [loadingIndices, setLoadingIndices] = useState<Record<number, boolean>>({})

  const isBookMode = duo.isWideLandscape && store.settings.autoBookModeInLandscape && !duo.horizontalFold
  const isRtl = store.settings.readingOrder === 'rtl'
  const firstPageAlone = store.settings.firstPageAlone
  const totalPages = Math.max(detail.pageCount, detail.thumbnails.length)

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

  useEffect(() => {
    if (thumbByIndex.has(pageIndex)) return
    const perPage = detail.thumbnails.length > 0 ? Math.max(20, Math.round(detail.thumbnails.length / Math.max(1, detail.loadedThumbPages))) : 40
    const targetThumbPage = Math.floor(pageIndex / perPage)
    let cancelled = false
    fetchGalleryDetail({
      gid: detail.gid,
      token: detail.token,
      thumbPage: targetThumbPage,
      useEx: store.settings.useExHentai,
      cookieHeader: getCookieHeader(),
    })
      .then((res) => {
        if (cancelled) return
        setDetail((prev) => {
          const seen = new Set(prev.thumbnails.map((t) => t.index))
          const merged = [...prev.thumbnails, ...res.thumbnails.filter((t) => !seen.has(t.index))].sort(
            (a, b) => a.index - b.index,
          )
          return { ...prev, thumbnails: merged }
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [pageIndex, thumbByIndex, detail.gid, detail.token, detail.thumbnails.length, detail.loadedThumbPages, store.settings.useExHentai])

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

  // Resolve full-resolution URLs for active pages + configurable preload ahead count
  useEffect(() => {
    const preload = Math.max(1, store.settings.preloadPageCount || 2)
    const targets = new Set<number>([...activePages, pageIndex - 1])
    for (let offset = 1; offset <= preload; offset += 1) {
      targets.add(pageIndex + offset)
    }
    for (const idx of targets) {
      if (idx < 0 || idx >= totalPages) continue
      if (resolvedUrls[idx] || loadingIndices[idx]) continue
      const thumb = thumbByIndex.get(idx)
      if (!thumb) continue

      setLoadingIndices((prev) => ({ ...prev, [idx]: true }))
      resolveFullImageUrl(thumb.pageUrl, getCookieHeader())
        .then((imgUrl) => {
          setResolvedUrls((prev) => ({ ...prev, [idx]: imgUrl }))
        })
        .catch(() => {})
        .finally(() => {
          setLoadingIndices((prev) => ({ ...prev, [idx]: false }))
        })
    }
  }, [activePages, pageIndex, totalPages, thumbByIndex, resolvedUrls, loadingIndices, store.settings.preloadPageCount])

  const goNext = useCallback(() => {
    if (isBookMode) {
      const nextSpread = spreads[currentSpreadIndex + 1]
      if (nextSpread) setPageIndex(nextSpread[0])
    } else if (pageIndex + 1 < totalPages) {
      setPageIndex(pageIndex + 1)
    }
  }, [isBookMode, spreads, currentSpreadIndex, pageIndex, totalPages])

  const goPrev = useCallback(() => {
    if (isBookMode) {
      const prevSpread = spreads[currentSpreadIndex - 1]
      if (prevSpread) setPageIndex(prevSpread[0])
    } else if (pageIndex > 0) {
      setPageIndex(pageIndex - 1)
    }
  }, [isBookMode, spreads, currentSpreadIndex, pageIndex])

  const effectiveRtl = store.settings.invertTapZones ? !isRtl : isRtl

  const onTapLeftZone = useCallback(() => {
    if (companionOpen) {
      setCompanionOpen(false)
      return
    }
    if (effectiveRtl) goNext()
    else goPrev()
  }, [companionOpen, effectiveRtl, goNext, goPrev])

  const onTapRightZone = useCallback(() => {
    if (companionOpen) {
      setCompanionOpen(false)
      return
    }
    if (effectiveRtl) goPrev()
    else goNext()
  }, [companionOpen, effectiveRtl, goPrev, goNext])

  const onTapCenterZone = useCallback(() => {
    if (companionOpen) {
      setCompanionOpen(false)
      return
    }
    setHudVisible((v) => !v)
  }, [companionOpen])

  const leftZoneGestures = useMemo(() => {
    const g = new TapGestureRecognizer()
    g.onTap = onTapLeftZone
    return [g]
  }, [onTapLeftZone])

  const centerZoneGestures = useMemo(() => {
    const g = new TapGestureRecognizer()
    g.onTap = onTapCenterZone
    return [g]
  }, [onTapCenterZone])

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
    const url = resolvedUrls[idx] ?? thumbByIndex.get(idx)?.thumbUrl
    return (
      <View
        layout={{ width, height, padding: pad, alignItems: align, justifyContent: 'center' }}
        style={{ background: '#050608' }}
      >
        {url ? (
          <RemoteImage
            url={url}
            resizeMode="contain"
            decodeSize="original"
            layout={{ width: innerW, height: innerH }}
            style={{ background: '#050608' }}
          />
        ) : (
          <Text fontSize={13} color="#8c94a3">
            {`Loading page ${idx + 1}...`}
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

  return (
    <View layout={{ flex: 1, position: 'relative' }} style={{ background: '#050608' }}>
      {/* Main Image Surface */}
      {isBookMode ? (
        <View layout={{ flex: 1, flexDirection: 'row' }}>
          {renderPageSlot(leftPageIdx, leftW, duo.height, 'flex-end')}
          {foldW > 0 ? <View layout={{ width: foldW }} style={{ background: '#000000' }} /> : null}
          {renderPageSlot(rightPageIdx, rightW, duo.height, 'flex-start')}
        </View>
      ) : (
        renderPageSlot(pageIndex, duo.width, duo.height, 'center')
      )}

      {/* Three-column Tap Gesture Zones (Left / Center HUD / Right) */}
      {!companionOpen ? (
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
          <View layout={{ flex: 3 }} gestureRecognizers={leftZoneGestures} />
          <View layout={{ flex: 4 }} gestureRecognizers={centerZoneGestures} />
          <View layout={{ flex: 3 }} gestureRecognizers={rightZoneGestures} />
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
            {pageLabel} · {isBookMode ? (isRtl ? 'Book RTL' : 'Book LTR') : 'Single'}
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
              <HudPillButton label="-10" accent={theme.accent} accentFg={theme.accentFg} onTap={() => setPageIndex(Math.max(0, pageIndex - 10))} />
              <HudPillButton label="‹ Prev" accent={theme.accent} accentFg={theme.accentFg} onTap={goPrev} />
              <HudPillButton label="Next ›" accent={theme.accent} accentFg={theme.accentFg} onTap={goNext} />
              <HudPillButton label="+10" accent={theme.accent} accentFg={theme.accentFg} onTap={() => setPageIndex(Math.min(totalPages - 1, pageIndex + 10))} />
            </LiquidGlassView>

            {/* Bottom-right smoked glass quick switches capsule (strictly between fold and trailing edge) */}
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
                gap: 6,
              }}
              style={{ cornerRadius: 18, background: hudBg }}
            >
              {isBookMode ? (
                <HudPillButton
                  label="±1 Shift"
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
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 10,
                paddingVertical: 8,
                gap: 6,
              }}
              style={{ cornerRadius: 18, background: hudBg }}
            >
              <HudPillButton label="‹ Prev" accent={theme.accent} accentFg={theme.accentFg} onTap={goPrev} />
              <HudPillButton
                label={isRtl ? 'RTL' : 'LTR'}
                accent={theme.accent}
                accentFg={theme.accentFg}
                onTap={() => updateSettings({ readingOrder: isRtl ? 'ltr' : 'rtl' })}
              />
              <HudPillButton label="Next ›" accent={theme.accent} accentFg={theme.accentFg} onTap={goNext} />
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
                                setPageIndex(t.index)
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
