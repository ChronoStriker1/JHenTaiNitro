import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import { Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { AppScrollView, GlassButton, RemoteImage, TapBox, ThumbImage, useTheme } from '../components/ui'
import { useDuoMetrics } from '../services/duo'
import {
  fetchGalleryDetail,
  getCategoryColor,
  type GalleryDetail,
  type GallerySummary,
} from '../services/ehApi'
import {
  getCookieHeader,
  getReadProgress,
  isBookmarked,
  recordHistory,
  toggleBookmark,
  useAppStore,
} from '../services/store'

export function DetailsScreen() {
  const theme = useTheme()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const store = useAppStore()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()

  const summary: GallerySummary = route.params.gallery
  const [detail, setDetail] = useState<GalleryDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMoreThumbs, setLoadingMoreThumbs] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rightTab, setRightTab] = useState<'pages' | 'comments'>('pages')

  const progressIdx = getReadProgress(summary.gid)
  const bookmarked = isBookmarked(summary.gid)

  const loadDetail = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetchGalleryDetail({
        gid: summary.gid,
        token: summary.token,
        thumbPage: 0,
        showAllComments: store.settings.showAllComments,
        useEx: store.settings.useExHentai,
        redirectToEhOnFallback: store.settings.redirectToEhOnFallback,
        cookieHeader: getCookieHeader(),
      })
      setDetail(res)
      if (res.title) {
        navigation.setOptions?.({ title: res.title })
      }
      recordHistory({
        ...summary,
        title: res.title || summary.title,
        coverUrl: res.coverUrl || summary.coverUrl,
        pageCount: res.pageCount || summary.pageCount,
        rating: res.rating || summary.rating,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [summary.gid, summary.token, store.settings.useExHentai])

  useEffect(() => {
    loadDetail()
  }, [loadDetail])

  const loadNextThumbPage = useCallback(async () => {
    if (!detail || loadingMoreThumbs) return
    if (detail.thumbnails.length >= detail.pageCount) return
    setLoadingMoreThumbs(true)
    try {
      const more = await fetchGalleryDetail({
        gid: detail.gid,
        token: detail.token,
        thumbPage: detail.loadedThumbPages,
        useEx: store.settings.useExHentai,
        cookieHeader: getCookieHeader(),
      })
      setDetail((prev) => {
        if (!prev) return more
        const seen = new Set(prev.thumbnails.map((t) => t.index))
        const merged = [...prev.thumbnails, ...more.thumbnails.filter((t) => !seen.has(t.index))].sort(
          (a, b) => a.index - b.index,
        )
        return {
          ...prev,
          thumbnails: merged,
          loadedThumbPages: prev.loadedThumbPages + 1,
        }
      })
    } catch (e) {
      console.error('Failed loading more thumbnails:', e)
    } finally {
      setLoadingMoreThumbs(false)
    }
  }, [detail, loadingMoreThumbs, store.settings.useExHentai])

  const openReader = useCallback(
    (startIndex: number) => {
      if (!detail || detail.thumbnails.length === 0) return
      navigation.navigate('Reader', {
        detail,
        initialIndex: Math.max(0, Math.min(startIndex, detail.pageCount - 1)),
      })
    },
    [detail, navigation],
  )

  const searchTag = useCallback(
    (ns: string, tag: string) => {
      navigation.push('BrowseFeed', { search: `${ns}:"${tag}$"` })
    },
    [navigation],
  )

  const infoContent = (
    <View layout={{ gap: 14 }}>
      {/* Cover + Title hero */}
      <View layout={{ flexDirection: 'row', gap: 14 }}>
        <RemoteImage
          url={detail?.coverUrl || summary.coverUrl}
          layout={{ width: 112, height: 158 }}
          style={{ cornerRadius: 12 }}
          resizeMode="cover"
        />
        <View layout={{ flex: 1, gap: 5 }}>
          <View
            layout={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3 }}
            style={{ cornerRadius: 6, background: getCategoryColor(detail?.category || summary.category) }}
          >
            <Text fontSize={10.5} fontWeight="bold" color="#ffffff">
              {detail?.category || summary.category}
            </Text>
          </View>
          <Text fontSize={16} fontWeight="bold" color={theme.text} numberOfLines={3} ellipsizeMode="tail">
            {detail?.title || summary.title}
          </Text>
          {store.settings.showJapaneseTitle && detail?.japaneseTitle && detail.japaneseTitle !== detail.title ? (
            <Text fontSize={12} color={theme.textMuted} numberOfLines={2} ellipsizeMode="tail">
              {detail.japaneseTitle}
            </Text>
          ) : null}
          <Text fontSize={12} color={theme.textMuted} numberOfLines={1}>
            {detail?.uploader || summary.uploader || 'Unknown uploader'} · {detail?.publishTime || summary.publishTime}
          </Text>
          <Text fontSize={12.5} fontWeight="semibold" color={theme.accent}>
            {`★ ${(detail?.rating ?? summary.rating).toFixed(2)} · ${detail?.pageCount ?? summary.pageCount} pages${detail?.fileSize ? ` · ${detail.fileSize}` : ''}`}
          </Text>
        </View>
      </View>

      {/* Primary CTA buttons */}
      <View layout={{ gap: 8 }}>
        <View layout={{ flexDirection: 'row', gap: 8 }}>
          <GlassButton
            label={progressIdx > 0 ? `Resume P${progressIdx + 1}` : 'Read'}
            active
            onTap={() => openReader(progressIdx)}
            layout={{ flex: 1, height: 42 }}
          />
          {progressIdx > 0 ? (
            <GlassButton label="P1" onTap={() => openReader(0)} layout={{ height: 42 }} />
          ) : null}
          <GlassButton
            label={bookmarked ? 'Saved ★' : 'Save'}
            onTap={() => toggleBookmark(detail ?? summary)}
            layout={{ height: 42 }}
          />
        </View>
        <View layout={{ flexDirection: 'row', gap: 8 }}>
          <GlassButton
            label={detail ? `Comments (${detail.comments.length})` : 'Comments'}
            onTap={() => {
              if (detail) {
                navigation.navigate('GalleryComments', { detail })
              }
            }}
            layout={{ flex: 1, height: 40 }}
          />
          <GlassButton
            label="H@H / DL"
            onTap={() => {
              if (detail) {
                navigation.navigate('GalleryDownload', { detail })
              }
            }}
            layout={{ flex: 1, height: 40 }}
          />
        </View>
      </View>

      {loading && !detail ? (
        <Text fontSize={13} color={theme.textMuted}>
          Loading tags, comments & pages...
        </Text>
      ) : error && !detail ? (
        <View layout={{ gap: 8 }}>
          <Text fontSize={13} color="#e05c5c">
            {error}
          </Text>
          <GlassButton label="Retry" active onTap={loadDetail} layout={{ alignSelf: 'flex-start' }} />
        </View>
      ) : null}

      {/* Tag Matrix */}
      {detail && Object.keys(detail.tagsByNamespace).length > 0 ? (
        <View
          layout={{ gap: 8, paddingTop: 10 }}
          style={{ borderColor: theme.border }}
        >
          {Object.entries(detail.tagsByNamespace).map(([ns, tags]) => (
            <View key={ns} layout={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <View layout={{ width: 68, paddingTop: 4 }}>
                <Text fontSize={11.5} fontWeight="semibold" color={theme.textMuted} numberOfLines={1}>
                  {ns}
                </Text>
              </View>
              <View layout={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {tags.map((tag) => (
                  <TapBox
                    key={`${ns}:${tag}`}
                    onTap={() => searchTag(ns, tag)}
                    layout={{ paddingHorizontal: 9, paddingVertical: 4 }}
                    style={{
                      cornerRadius: 8,
                      background: theme.surfaceAlt,
                      borderColor: theme.border,
                    }}
                  >
                    <Text fontSize={11.5} fontWeight="medium" color={theme.text}>
                      {tag}
                    </Text>
                  </TapBox>
                ))}
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  )

  const renderPagesGrid = (paneWidth: number) => {
    const thumbCols = store.settings.detailThumbColumns > 0 ? store.settings.detailThumbColumns : 3
    const gap = 8
    const thumbW = Math.max(64, Math.floor((paneWidth - 28 - gap * (thumbCols - 1)) / thumbCols))
    const thumbH = Math.round(thumbW * 1.42)
    const thumbs = detail?.thumbnails ?? []
    const rows: typeof thumbs[] = []
    for (let i = 0; i < thumbs.length; i += thumbCols) {
      rows.push(thumbs.slice(i, i + thumbCols))
    }

    return (
      <View layout={{ gap: 10 }}>
        {rows.map((row, rIdx) => (
          <View key={rIdx} layout={{ flexDirection: 'row', gap }}>
            {row.map((t) => {
              const isCurrent = t.index === progressIdx
              return (
                <TapBox
                  key={t.index}
                  onTap={() => openReader(t.index)}
                  layout={{ width: thumbW, alignItems: 'center', gap: 4 }}
                >
                  <View
                    layout={{
                      width: thumbW,
                      height: thumbH,
                      overflow: 'hidden',
                      borderWidth: isCurrent ? 2 : 0,
                    }}
                    style={{
                      cornerRadius: 8,
                      borderColor: theme.accent,
                      background: theme.surfaceAlt,
                    }}
                  >
                    <ThumbImage
                      thumb={t}
                      layout={{ width: thumbW, height: thumbH }}
                    />
                  </View>
                  <Text
                    fontSize={11}
                    fontWeight={isCurrent ? 'bold' : 'regular'}
                    color={isCurrent ? theme.accent : theme.textMuted}
                  >
                    {String(t.index + 1)}
                  </Text>
                </TapBox>
              )
            })}
          </View>
        ))}

        {detail && detail.thumbnails.length < detail.pageCount ? (
          <View layout={{ alignItems: 'center', paddingTop: 8 }}>
            <GlassButton
              label={
                loadingMoreThumbs
                  ? 'Loading...'
                  : `Load More Pages (${detail.thumbnails.length}/${detail.pageCount})`
              }
              onTap={loadNextThumbPage}
            />
          </View>
        ) : null}
      </View>
    )
  }

  const commentsList = useMemo(() => {
    const comments = detail?.comments ?? []
    if (comments.length === 0) {
      return (
        <View layout={{ paddingVertical: 28, alignItems: 'center' }}>
          <Text fontSize={13} color={theme.textMuted}>
            No comments yet.
          </Text>
        </View>
      )
    }
    return (
      <View layout={{ gap: 10 }}>
        {comments.map((c) => (
          <View
            key={c.id}
            layout={{ padding: 12, gap: 5 }}
            style={{
              background: theme.surface,
              cornerRadius: 12,
              borderColor: theme.border,
            }}
          >
            <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text
                fontSize={12}
                fontWeight="bold"
                color={c.isUploader ? theme.accent : theme.text}
                numberOfLines={1}
              >
                {c.author}
                {c.isUploader ? ' · Uploader' : ''}
              </Text>
              <Text fontSize={11} color={theme.textMuted}>
                {c.score}
              </Text>
            </View>
            {c.time ? (
              <Text fontSize={10.5} color={theme.textMuted}>
                {c.time}
              </Text>
            ) : null}
            <Text fontSize={12.5} lineHeight={18} color={theme.text}>
              {c.text}
            </Text>
          </View>
        ))}
      </View>
    )
  }, [detail?.comments, theme])

  // Book Dossier Two-Pane mode when open in wide landscape on iPhone Duo
  if (duo.isWideLandscape) {
    const usableW = Math.max(600, duo.width - insets.left - insets.right)
    const leftW = duo.verticalFold
      ? Math.max(260, duo.verticalFold.left - insets.left)
      : Math.floor(usableW * 0.5)
    const foldGap = duo.verticalFold ? Math.max(20, duo.verticalFold.width) : 1
    const rightW = Math.max(260, usableW - leftW - foldGap)

    return (
      <View
        layout={{
          flex: 1,
          flexDirection: 'row',
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
        style={{ background: theme.bg }}
      >
        {/* Left Half: Pinned Gallery Info + Tags */}
        <View layout={{ width: leftW, flexShrink: 0 }}>
          <AppScrollView contentInsetAdjustmentBehavior="automatic" layout={{ flex: 1 }}>
            <View layout={{ padding: 16, paddingBottom: insets.bottom + 28 }}>{infoContent}</View>
          </AppScrollView>
        </View>

        {/* Center Spine / Physical Fold Gutter */}
        <View
          layout={{ width: foldGap }}
          style={{ background: duo.verticalFold ? '#000000' : theme.border }}
        />

        {/* Right Half: Switchable Pages Contact Sheet | Comments */}
        <View layout={{ flex: 1 }}>
          <AppScrollView contentInsetAdjustmentBehavior="automatic" layout={{ flex: 1 }}>
            <View layout={{ padding: 14, paddingBottom: insets.bottom + 28, gap: 12 }}>
              <View
                layout={{ flexDirection: 'row', padding: 3, gap: 4 }}
                style={{ background: theme.surfaceAlt, cornerRadius: 12 }}
              >
                <TapBox
                  onTap={() => setRightTab('pages')}
                  layout={{ flex: 1, paddingVertical: 8, alignItems: 'center' }}
                  style={{
                    cornerRadius: 9,
                    background: rightTab === 'pages' ? theme.surface : 'transparent',
                  }}
                >
                  <Text
                    fontSize={12.5}
                    fontWeight="semibold"
                    color={rightTab === 'pages' ? theme.text : theme.textMuted}
                  >
                    {`Pages (${detail?.pageCount ?? summary.pageCount})`}
                  </Text>
                </TapBox>
                {store.settings.showComments ? (
                  <TapBox
                    onTap={() => setRightTab('comments')}
                    layout={{ flex: 1, paddingVertical: 8, alignItems: 'center' }}
                    style={{
                      cornerRadius: 9,
                      background: rightTab === 'comments' ? theme.surface : 'transparent',
                    }}
                  >
                    <Text
                      fontSize={12.5}
                      fontWeight="semibold"
                      color={rightTab === 'comments' ? theme.text : theme.textMuted}
                    >
                      {`Comments (${detail?.comments.length ?? 0})`}
                    </Text>
                  </TapBox>
                ) : null}
              </View>

              {!store.settings.showComments || rightTab === 'pages' ? renderPagesGrid(rightW) : commentsList}
            </View>
          </AppScrollView>
        </View>
      </View>
    )
  }

  // Standard single-column layout on Outer Display or Portrait
  const singleW = Math.max(280, duo.width - insets.left - insets.right)
  return (
    <View
      layout={{ flex: 1, paddingLeft: insets.left, paddingRight: insets.right }}
      style={{ background: theme.bg }}
    >
      <AppScrollView contentInsetAdjustmentBehavior="automatic" layout={{ flex: 1 }}>
        <View layout={{ padding: 14, paddingBottom: insets.bottom + 28, gap: 16 }}>
          {infoContent}
          <Text fontSize={15} fontWeight="bold" color={theme.text}>
            {`Pages (${detail?.pageCount ?? summary.pageCount})`}
          </Text>
          {renderPagesGrid(singleW)}
          {store.settings.showComments && detail && detail.comments.length > 0 ? (
            <View layout={{ gap: 10 }}>
              <Text fontSize={15} fontWeight="bold" color={theme.text}>
                {`Comments (${detail.comments.length})`}
              </Text>
              {commentsList}
            </View>
          ) : null}
        </View>
      </AppScrollView>
    </View>
  )
}
