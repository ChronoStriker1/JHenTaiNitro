import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import {
  Text,
  TextInput,
  useSafeAreaInsets,
  View,
  type TextInputRef,
} from 'nitro-ui-renderer'
import { AppScrollView, GalleryCoverCard, GalleryListRow, GlassButton, TapBox, useTheme } from '../components/ui'
import { dismissKeyboard, useDuoMetrics, useScrollNearBottom } from '../services/duo'
import {
  countActiveFilters,
  fetchFeed,
  type FeedSource,
  type GallerySummary,
  type SearchFilters,
} from '../services/ehApi'
import {
  getCookieHeader,
  hasLoggedIn,
  resetFilters,
  useAppStore,
} from '../services/store'

const BASE_SOURCES: { key: FeedSource; label: string }[] = [
  { key: 'popular', label: 'Popular' },
  { key: 'latest', label: 'Latest' },
  { key: 'manga', label: 'Manga' },
  { key: 'doujinshi', label: 'Doujinshi' },
  { key: 'artistcg', label: 'Artist CG' },
]

const AUTH_SOURCES: { key: FeedSource; label: string }[] = [
  { key: 'watched', label: 'Watched' },
  { key: 'favorites', label: 'Favorites' },
]

export function BrowseScreen() {
  const theme = useTheme()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const store = useAppStore()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()

  const initialSearch: string = route.params?.search ?? ''
  const [source, setSource] = useState<FeedSource>(store.settings.defaultFeed || 'popular')
  const [searchText, setSearchText] = useState(initialSearch)
  const [committedSearch, setCommittedSearch] = useState(initialSearch)
  const [galleries, setGalleries] = useState<GallerySummary[]>([])
  const [nextGid, setNextGid] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const searchInputRef = useRef<TextInputRef | null>(null)
  const requestIdRef = useRef(0)

  const activeFilterCount = countActiveFilters(store.filters)
  const loggedIn = hasLoggedIn(store.settings)
  const visibleSources = loggedIn ? [...BASE_SOURCES, ...AUTH_SOURCES] : BASE_SOURCES
  const filtersSignature = JSON.stringify(store.filters)

  const loadFeed = useCallback(
    async (opts: { reset: boolean; next?: string; src?: FeedSource; query?: string; filters?: SearchFilters }) => {
      const reqId = ++requestIdRef.current
      const targetSource = opts.src ?? source
      const targetQuery = opts.query ?? committedSearch
      const targetFilters = opts.filters ?? store.filters
      if (opts.reset) {
        setLoading(true)
        setLoadingMore(false)
        setNextGid(undefined)
        setError(null)
      } else {
        setLoadingMore(true)
      }
      try {
        const res = await fetchFeed({
          source: targetSource,
          search: targetQuery,
          filters: targetFilters,
          nextGid: opts.reset ? undefined : opts.next,
          useEx: store.settings.useExHentai,
          cookieHeader: getCookieHeader(),
        })
        if (reqId !== requestIdRef.current) return
        setGalleries((prev) => {
          if (opts.reset) return res.galleries
          const seen = new Set(prev.map((g) => g.gid))
          return [...prev, ...res.galleries.filter((g) => !seen.has(g.gid))]
        })
        setNextGid(res.nextGid)
      } catch (e) {
        if (reqId !== requestIdRef.current) return
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [source, committedSearch, filtersSignature, store.settings.useExHentai],
  )

  useEffect(() => {
    loadFeed({ reset: true, src: source, query: committedSearch, filters: store.filters })
  }, [
    source,
    committedSearch,
    filtersSignature,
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

  // Auto-load next page when scrolling near bottom (no manual button tap needed)
  useScrollNearBottom(
    Boolean(store.settings.autoLoadMore && nextGid && !loading && !loadingMore && galleries.length > 0),
    () => {
      if (nextGid && !loading && !loadingMore) {
        loadFeed({ reset: false, next: nextGid })
      }
    },
  )

  // Compute fold-aware grid metrics: Auto = 4 columns (2+2 around fold) on inner landscape, 2 columns on outer/portrait
  const usableWidth = Math.max(280, duo.width - insets.left - insets.right)
  const autoFourCol = duo.isWideLandscape && usableWidth >= 600
  const cols = store.settings.gridColumns > 0 ? store.settings.gridColumns : autoFourCol ? 4 : 2
  const splitAroundFold = duo.isWideLandscape && cols >= 4 && cols % 2 === 0
  const horizontalPad = 14
  const cardGap = 10
  const foldExtraGap = splitAroundFold
    ? duo.verticalFold
      ? Math.max(16, Math.round(duo.verticalFold.width))
      : 16
    : 0

  const cardWidth = useMemo(() => {
    const totalGaps = (cols - 1) * cardGap + (splitAroundFold ? foldExtraGap - cardGap : 0)
    return Math.max(96, Math.floor((usableWidth - horizontalPad * 2 - totalGaps) / cols))
  }, [usableWidth, cols, splitAroundFold, foldExtraGap])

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
          {/* Search bar + Filters button */}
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
            <GlassButton
              label={activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}
              active={activeFilterCount > 0}
              onTap={() => {
                dismissKeyboard()
                navigation.navigate('Filters')
              }}
              layout={{ height: 40 }}
            />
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

          {/* Compact active-filter indicator bar */}
          {activeFilterCount > 0 ? (
            <View
              layout={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 12,
                paddingVertical: 8,
                gap: 10,
              }}
              style={{ background: theme.surface, cornerRadius: 12, borderColor: theme.border }}
            >
              <Text fontSize={12.5} color={theme.textMuted} layout={{ flex: 1 }} numberOfLines={1}>
                {store.filters.languages.length > 0
                  ? `Filters active · Languages: ${store.filters.languages.join(', ')}`
                  : `${activeFilterCount} active filter${activeFilterCount > 1 ? 's' : ''} applied`}
              </Text>
              <TapBox
                onTap={resetFilters}
                layout={{ paddingHorizontal: 8, paddingVertical: 4 }}
                style={{ cornerRadius: 8, background: theme.surfaceAlt }}
              >
                <Text fontSize={12} fontWeight="semibold" color={theme.accent}>
                  Reset
                </Text>
              </TapBox>
            </View>
          ) : null}

          {/* Source filter chips */}
          {!committedSearch ? (
            <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {visibleSources.map((s) => (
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
          ) : !loading && galleries.length === 0 ? (
            <View
              layout={{ padding: 24, gap: 10, alignItems: 'center' }}
              style={{ background: theme.surface, cornerRadius: 14 }}
            >
              <Text fontSize={14} fontWeight="semibold" color={theme.text}>
                No galleries matched your filters
              </Text>
              {activeFilterCount > 0 ? (
                <GlassButton label="Reset Filters" active onTap={resetFilters} />
              ) : null}
            </View>
          ) : null}

          {/* Gallery Feed: Cover Wall Grid OR Compact/Minimal List */}
          {store.settings.listMode === 'grid' ? (
            <View layout={{ gap: 14 }}>
              {rows.map((row, rIdx) => (
                <View key={row[0]?.gid ?? rIdx} layout={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                  {row.map((gallery, cIdx) => {
                    const isRightOfFold = splitAroundFold && cIdx === cols / 2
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
          ) : (
            <View layout={{ gap: store.settings.listMode === 'compactList' ? 10 : 6 }}>
              {galleries.map((gallery) => (
                <GalleryListRow
                  key={gallery.gid}
                  gallery={gallery}
                  compact={store.settings.listMode === 'compactList'}
                  showTags={store.settings.showTagsOnList}
                  progressPage={store.readProgress[String(gallery.gid)]}
                  onPress={() => openDetails(gallery)}
                />
              ))}
            </View>
          )}

          {/* Auto-pagination footer */}
          {nextGid ? (
            <View layout={{ alignItems: 'center', paddingVertical: 14 }}>
              {loadingMore ? (
                <Text fontSize={13} color={theme.textMuted}>
                  Loading next page...
                </Text>
              ) : !store.settings.autoLoadMore ? (
                <GlassButton
                  label="Load More Galleries"
                  onTap={() => loadFeed({ reset: false, next: nextGid })}
                  layout={{ paddingHorizontal: 24, paddingVertical: 10 }}
                />
              ) : (
                <TapBox
                  onTap={() => loadFeed({ reset: false, next: nextGid })}
                  layout={{ paddingHorizontal: 14, paddingVertical: 8 }}
                >
                  <Text fontSize={12} color={theme.textMuted}>
                    Scroll for more galleries
                  </Text>
                </TapBox>
              )}
            </View>
          ) : null}
        </View>
      </AppScrollView>
    </View>
  )
}
