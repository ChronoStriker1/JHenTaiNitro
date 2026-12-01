import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import {
  Text,
  TextInput,
  useSafeAreaInsets,
  View,
  type TextInputRef,
} from 'nitro-ui-renderer'
import { AppScrollView, GalleryCoverCard, GlassButton, TapBox, useTheme } from '../components/ui'
import { dismissKeyboard, useDuoMetrics } from '../services/duo'
import { fetchFeed, type FeedSource, type GallerySummary } from '../services/ehApi'
import { getCookieHeader, useAppStore } from '../services/store'

const SOURCES: { key: FeedSource; label: string }[] = [
  { key: 'popular', label: 'Popular' },
  { key: 'latest', label: 'Latest' },
  { key: 'manga', label: 'Manga' },
  { key: 'doujinshi', label: 'Doujinshi' },
  { key: 'artistcg', label: 'Artist CG' },
]

export function BrowseScreen() {
  const theme = useTheme()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const store = useAppStore()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()

  const initialSearch: string = route.params?.search ?? ''
  const [source, setSource] = useState<FeedSource>('popular')
  const [searchText, setSearchText] = useState(initialSearch)
  const [committedSearch, setCommittedSearch] = useState(initialSearch)
  const [galleries, setGalleries] = useState<GallerySummary[]>([])
  const [nextGid, setNextGid] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const searchInputRef = useRef<TextInputRef | null>(null)

  const loadFeed = useCallback(
    async (opts: { reset: boolean; next?: string; src?: FeedSource; query?: string }) => {
      const targetSource = opts.src ?? source
      const targetQuery = opts.query ?? committedSearch
      if (opts.reset) {
        setLoading(true)
        setError(null)
      } else {
        setLoadingMore(true)
      }
      try {
        const res = await fetchFeed({
          source: targetSource,
          search: targetQuery,
          nextGid: opts.reset ? undefined : opts.next,
          useEx: store.settings.useExHentai,
          cookieHeader: getCookieHeader(),
        })
        setGalleries((prev) => {
          if (opts.reset) return res.galleries
          const seen = new Set(prev.map((g) => g.gid))
          return [...prev, ...res.galleries.filter((g) => !seen.has(g.gid))]
        })
        setNextGid(res.nextGid)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [source, committedSearch, store.settings.useExHentai],
  )

  useEffect(() => {
    loadFeed({ reset: true, src: source, query: committedSearch })
  }, [
    source,
    committedSearch,
    store.settings.useExHentai,
    store.settings.ipbMemberId,
    store.settings.ipbPassHash,
    store.settings.igneous,
  ])

  const openDetails = useCallback(
    (gallery: GallerySummary) => {
      navigation.navigate('Details', { gallery })
    },
    [navigation],
  )

  // Compute fold-aware grid metrics: 4 columns (2+2 around fold) on inner landscape, 2 columns on outer/portrait
  const usableWidth = Math.max(280, duo.width - insets.left - insets.right)
  const isFourCol = duo.isWideLandscape && usableWidth >= 600
  const cols = isFourCol ? 4 : 2
  const horizontalPad = 14
  const cardGap = 10
  const foldExtraGap = isFourCol
    ? duo.verticalFold
      ? Math.max(16, Math.round(duo.verticalFold.width))
      : 16
    : 0

  const cardWidth = useMemo(() => {
    const totalGaps = (cols - 1) * cardGap + (isFourCol ? foldExtraGap - cardGap : 0)
    return Math.max(110, Math.floor((usableWidth - horizontalPad * 2 - totalGaps) / cols))
  }, [usableWidth, cols, isFourCol, foldExtraGap])

  const rows = useMemo(() => {
    const out: GallerySummary[][] = []
    for (let i = 0; i < galleries.length; i += cols) {
      out.push(galleries.slice(i, i + cols))
    }
    return out
  }, [galleries, cols])

  const handleSearchSubmit = useCallback(() => {
    searchInputRef.current?.blur()
    dismissKeyboard()
    setCommittedSearch(searchText.trim())
  }, [searchText])

  return (
    <View
      layout={{
        flex: 1,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      style={{ background: theme.bg }}
    >
      <AppScrollView
        contentInsetAdjustmentBehavior="automatic"
        layout={{ flex: 1 }}
      >
        <View
          layout={{
            paddingHorizontal: horizontalPad,
            paddingTop: 10,
            paddingBottom: insets.bottom + 28,
            gap: 12,
          }}
        >
          {/* Search bar */}
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View
              layout={{ flex: 1, height: 40, justifyContent: 'center', paddingHorizontal: 12 }}
              style={{
                background: theme.surface,
                cornerRadius: 14,
                borderColor: theme.border,
              }}
            >
              <TextInput
                ref={searchInputRef as any}
                defaultValue={initialSearch}
                placeholder="Search tags, artist, or title..."
                onTextChanged={(c) => setSearchText(c.text)}
                layout={{ flex: 1, height: 38 }}
              />
            </View>
            <GlassButton label="Go" active onTap={handleSearchSubmit} layout={{ height: 40 }} />
            {committedSearch ? (
              <GlassButton
                label="Clear"
                onTap={() => {
                  setSearchText('')
                  setCommittedSearch('')
                  searchInputRef.current?.setText('')
                }}
                layout={{ height: 40 }}
              />
            ) : null}
          </View>

          {/* Source filter chips */}
          {!committedSearch ? (
            <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {SOURCES.map((s) => (
                <TapBox
                  key={s.key}
                  onTap={() => setSource(s.key)}
                  layout={{ paddingHorizontal: 12, paddingVertical: 6 }}
                  style={{
                    cornerRadius: 16,
                    background: source === s.key ? theme.accent : theme.surface,
                    borderColor: source === s.key ? theme.accent : theme.border,
                  }}
                >
                  <Text
                    fontSize={12.5}
                    fontWeight="semibold"
                    color={source === s.key ? theme.accentFg : theme.text}
                  >
                    {s.label}
                  </Text>
                </TapBox>
              ))}
              <TapBox
                onTap={() => loadFeed({ reset: true })}
                layout={{ paddingHorizontal: 10, paddingVertical: 6 }}
                style={{ cornerRadius: 16, background: theme.surfaceAlt }}
              >
                <Text fontSize={12.5} fontWeight="medium" color={theme.textMuted}>
                  Refresh
                </Text>
              </TapBox>
            </View>
          ) : (
            <Text fontSize={13} fontWeight="semibold" color={theme.textMuted}>
              Results for “{committedSearch}”
            </Text>
          )}

          {/* Status states */}
          {loading && galleries.length === 0 ? (
            <View layout={{ paddingVertical: 60, alignItems: 'center' }}>
              <Text fontSize={14} color={theme.textMuted}>
                Loading galleries from {store.settings.useExHentai ? 'ExHentai' : 'E-Hentai'}...
              </Text>
            </View>
          ) : error && galleries.length === 0 ? (
            <View
              layout={{ padding: 20, gap: 10, alignItems: 'center' }}
              style={{ background: theme.surface, cornerRadius: 14 }}
            >
              <Text fontSize={14} fontWeight="semibold" color={theme.text}>
                Could not load galleries
              </Text>
              <Text fontSize={12.5} color={theme.textMuted}>
                {error}
              </Text>
              <GlassButton label="Retry" active onTap={() => loadFeed({ reset: true })} />
            </View>
          ) : null}

          {/* Fold-aware 2-col or 2+2 4-col Cover Wall */}
          <View layout={{ gap: 14 }}>
            {rows.map((row, rIdx) => (
              <View key={row[0]?.gid ?? rIdx} layout={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                {row.map((gallery, cIdx) => {
                  const isRightOfFold = isFourCol && cIdx === 2
                  const marginLeft = cIdx === 0 ? 0 : isRightOfFold ? foldExtraGap : cardGap
                  return (
                    <View key={gallery.gid} layout={{ marginLeft }}>
                      <GalleryCoverCard
                        gallery={gallery}
                        width={cardWidth}
                        progressPage={store.readProgress[String(gallery.gid)]}
                        onPress={() => openDetails(gallery)}
                      />
                    </View>
                  )
                })}
              </View>
            ))}
          </View>

          {/* Pagination */}
          {nextGid ? (
            <View layout={{ alignItems: 'center', paddingTop: 10 }}>
              <GlassButton
                label={loadingMore ? 'Loading...' : 'Load More Galleries'}
                onTap={() => {
                  if (!loadingMore) loadFeed({ reset: false, next: nextGid })
                }}
                layout={{ paddingHorizontal: 24, paddingVertical: 10 }}
              />
            </View>
          ) : null}
        </View>
      </AppScrollView>
    </View>
  )
}
