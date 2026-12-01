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
  DEFAULT_SEARCH_FILTERS,
  fetchFeed,
  getCategoryColor,
  type FeedSource,
  type GallerySummary,
  type SearchFilters,
} from '../services/ehApi'
import {
  getCookieHeader,
  hasLoggedIn,
  resetFilters,
  updateFilters,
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

const CATEGORY_TOGGLES: { key: keyof SearchFilters; label: string; category: string }[] = [
  { key: 'includeDoujinshi', label: 'Doujinshi', category: 'Doujinshi' },
  { key: 'includeManga', label: 'Manga', category: 'Manga' },
  { key: 'includeArtistCG', label: 'Artist CG', category: 'Artist CG' },
  { key: 'includeGameCG', label: 'Game CG', category: 'Game CG' },
  { key: 'includeWestern', label: 'Western', category: 'Western' },
  { key: 'includeNonH', label: 'Non-H', category: 'Non-H' },
  { key: 'includeImageSet', label: 'Image Set', category: 'Image Set' },
  { key: 'includeCosplay', label: 'Cosplay', category: 'Cosplay' },
  { key: 'includeAsianPorn', label: 'Asian Porn', category: 'Asian Porn' },
  { key: 'includeMisc', label: 'Misc', category: 'Misc' },
]

const LANGUAGES: { value: string; label: string }[] = [
  { value: '', label: 'Any' },
  { value: 'english', label: 'English' },
  { value: 'japanese', label: 'Japanese' },
  { value: 'chinese', label: 'Chinese' },
  { value: 'korean', label: 'Korean' },
  { value: 'spanish', label: 'Spanish' },
  { value: 'french', label: 'French' },
  { value: 'russian', label: 'Russian' },
]

const RATINGS: { value: number; label: string }[] = [
  { value: 1, label: 'Any' },
  { value: 2, label: '2★+' },
  { value: 3, label: '3★+' },
  { value: 4, label: '4★+' },
  { value: 5, label: '5★' },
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
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [draftFilters, setDraftFilters] = useState<SearchFilters>(store.filters)
  const [galleries, setGalleries] = useState<GallerySummary[]>([])
  const [nextGid, setNextGid] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const searchInputRef = useRef<TextInputRef | null>(null)
  const minPageRef = useRef<TextInputRef | null>(null)
  const maxPageRef = useRef<TextInputRef | null>(null)

  const activeFilterCount = countActiveFilters(store.filters)
  const loggedIn = hasLoggedIn(store.settings)
  const visibleSources = loggedIn ? [...BASE_SOURCES, ...AUTH_SOURCES] : BASE_SOURCES
  const filtersSignature = JSON.stringify(store.filters)

  const loadFeed = useCallback(
    async (opts: { reset: boolean; next?: string; src?: FeedSource; query?: string; filters?: SearchFilters }) => {
      const targetSource = opts.src ?? source
      const targetQuery = opts.query ?? committedSearch
      const targetFilters = opts.filters ?? store.filters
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
          filters: targetFilters,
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

  const toggleFiltersPanel = () => {
    dismissKeyboard()
    if (!filtersOpen) {
      setDraftFilters(store.filters)
    }
    setFiltersOpen((v) => !v)
  }

  const setAllCategories = (enabled: boolean) => {
    setDraftFilters((prev) => ({
      ...prev,
      includeDoujinshi: enabled,
      includeManga: enabled,
      includeArtistCG: enabled,
      includeGameCG: enabled,
      includeWestern: enabled,
      includeNonH: enabled,
      includeImageSet: enabled,
      includeCosplay: enabled,
      includeAsianPorn: enabled,
      includeMisc: enabled,
    }))
  }

  const handleApplyFilters = () => {
    dismissKeyboard()
    updateFilters(draftFilters)
    if (source === 'popular' && countActiveFilters(draftFilters) > 0) {
      setSource('latest')
    }
    setFiltersOpen(false)
  }

  const handleResetFilters = () => {
    dismissKeyboard()
    setDraftFilters({ ...DEFAULT_SEARCH_FILTERS })
    minPageRef.current?.setText('')
    maxPageRef.current?.setText('')
    resetFilters()
  }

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
              active={filtersOpen || activeFilterCount > 0}
              onTap={toggleFiltersPanel}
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

          {/* Expandable Filters Panel (matches original JHenTai SearchConfig) */}
          {filtersOpen ? (
            <View
              layout={{ padding: 14, gap: 12 }}
              style={{
                background: theme.surface,
                cornerRadius: 16,
                borderColor: theme.border,
              }}
            >
              {/* Categories */}
              <View layout={{ gap: 6 }}>
                <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text fontSize={12} fontWeight="bold" color={theme.textMuted}>
                    CATEGORIES
                  </Text>
                  <View layout={{ flexDirection: 'row', gap: 8 }}>
                    <TapBox
                      onTap={() => setAllCategories(true)}
                      layout={{ paddingHorizontal: 8, paddingVertical: 3 }}
                      style={{ cornerRadius: 8, background: theme.surfaceAlt }}
                    >
                      <Text fontSize={11.5} fontWeight="semibold" color={theme.text}>
                        All
                      </Text>
                    </TapBox>
                    <TapBox
                      onTap={() => setAllCategories(false)}
                      layout={{ paddingHorizontal: 8, paddingVertical: 3 }}
                      style={{ cornerRadius: 8, background: theme.surfaceAlt }}
                    >
                      <Text fontSize={11.5} fontWeight="semibold" color={theme.textMuted}>
                        None
                      </Text>
                    </TapBox>
                  </View>
                </View>

                <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {CATEGORY_TOGGLES.map((cat) => {
                    const enabled = Boolean(draftFilters[cat.key])
                    const color = getCategoryColor(cat.category)
                    return (
                      <TapBox
                        key={cat.key}
                        onTap={() =>
                          setDraftFilters((prev) => ({
                            ...prev,
                            [cat.key]: !prev[cat.key],
                          }))
                        }
                        layout={{ paddingHorizontal: 10, paddingVertical: 6 }}
                        style={{
                          cornerRadius: 10,
                          background: enabled ? color : theme.surfaceAlt,
                          borderColor: enabled ? color : theme.border,
                        }}
                      >
                        <Text
                          fontSize={12}
                          fontWeight="semibold"
                          color={enabled ? '#ffffff' : theme.textMuted}
                        >
                          {cat.label}
                        </Text>
                      </TapBox>
                    )
                  })}
                </View>
              </View>

              {/* Language */}
              <View layout={{ gap: 6 }}>
                <Text fontSize={12} fontWeight="bold" color={theme.textMuted}>
                  LANGUAGE
                </Text>
                <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {LANGUAGES.map((lang) => {
                    const selected = draftFilters.language === lang.value
                    return (
                      <TapBox
                        key={lang.label}
                        onTap={() => setDraftFilters((prev) => ({ ...prev, language: lang.value }))}
                        layout={{ paddingHorizontal: 10, paddingVertical: 5 }}
                        style={{
                          cornerRadius: 12,
                          background: selected ? theme.accent : theme.surfaceAlt,
                        }}
                      >
                        <Text
                          fontSize={12}
                          fontWeight="semibold"
                          color={selected ? theme.accentFg : theme.text}
                        >
                          {lang.label}
                        </Text>
                      </TapBox>
                    )
                  })}
                </View>
              </View>

              {/* Minimum Rating + Page Range */}
              <View layout={{ flexDirection: duo.isWideLandscape ? 'row' : 'column', gap: 12 }}>
                <View layout={{ flex: 1, gap: 6 }}>
                  <Text fontSize={12} fontWeight="bold" color={theme.textMuted}>
                    MINIMUM RATING
                  </Text>
                  <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {RATINGS.map((r) => {
                      const selected = draftFilters.minimumRating === r.value
                      return (
                        <TapBox
                          key={r.value}
                          onTap={() => setDraftFilters((prev) => ({ ...prev, minimumRating: r.value }))}
                          layout={{ paddingHorizontal: 10, paddingVertical: 6 }}
                          style={{
                            cornerRadius: 10,
                            background: selected ? theme.accent : theme.surfaceAlt,
                          }}
                        >
                          <Text
                            fontSize={12}
                            fontWeight="semibold"
                            color={selected ? theme.accentFg : theme.text}
                          >
                            {r.label}
                          </Text>
                        </TapBox>
                      )
                    })}
                  </View>
                </View>

                <View layout={{ flex: 1, gap: 6 }}>
                  <Text fontSize={12} fontWeight="bold" color={theme.textMuted}>
                    PAGE COUNT
                  </Text>
                  <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View
                      layout={{ flex: 1, height: 34, paddingHorizontal: 10, justifyContent: 'center' }}
                      style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
                    >
                      <TextInput
                        ref={minPageRef as any}
                        defaultValue={draftFilters.pageAtLeast}
                        placeholder="Min"
                        onTextChanged={(c) =>
                          setDraftFilters((prev) => ({ ...prev, pageAtLeast: c.text.replace(/[^0-9]/g, '') }))
                        }
                        layout={{ flex: 1, height: 32 }}
                      />
                    </View>
                    <Text fontSize={12} color={theme.textMuted}>
                      to
                    </Text>
                    <View
                      layout={{ flex: 1, height: 34, paddingHorizontal: 10, justifyContent: 'center' }}
                      style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
                    >
                      <TextInput
                        ref={maxPageRef as any}
                        defaultValue={draftFilters.pageAtMost}
                        placeholder="Max"
                        onTextChanged={(c) =>
                          setDraftFilters((prev) => ({ ...prev, pageAtMost: c.text.replace(/[^0-9]/g, '') }))
                        }
                        layout={{ flex: 1, height: 32 }}
                      />
                    </View>
                  </View>
                </View>
              </View>

              {/* Advanced Flags */}
              <View layout={{ gap: 6 }}>
                <Text fontSize={12} fontWeight="bold" color={theme.textMuted}>
                  ADVANCED OPTIONS
                </Text>
                <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {(
                    [
                      { key: 'onlySearchExpunged', label: 'Show Expunged' },
                      { key: 'onlyWithTorrents', label: 'Only With Torrents' },
                      { key: 'disableLanguageFilter', label: 'Ignore Lang Filter' },
                      { key: 'disableUploaderFilter', label: 'Ignore Uploader Filter' },
                      { key: 'disableTagFilter', label: 'Ignore Tag Filter' },
                    ] as { key: keyof SearchFilters; label: string }[]
                  ).map((flag) => {
                    const active = Boolean(draftFilters[flag.key])
                    return (
                      <TapBox
                        key={flag.key}
                        onTap={() =>
                          setDraftFilters((prev) => ({ ...prev, [flag.key]: !prev[flag.key] }))
                        }
                        layout={{ paddingHorizontal: 10, paddingVertical: 6 }}
                        style={{
                          cornerRadius: 10,
                          background: active ? theme.accent : theme.surfaceAlt,
                        }}
                      >
                        <Text
                          fontSize={12}
                          fontWeight="semibold"
                          color={active ? theme.accentFg : theme.text}
                        >
                          {active ? `✓ ${flag.label}` : flag.label}
                        </Text>
                      </TapBox>
                    )
                  })}
                </View>
              </View>

              {/* Actions */}
              <View layout={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
                <GlassButton label="Reset Filters" onTap={handleResetFilters} layout={{ flex: 1 }} />
                <GlassButton label="Apply Filters" active onTap={handleApplyFilters} layout={{ flex: 1 }} />
              </View>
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
                <GlassButton label="Reset Filters" active onTap={handleResetFilters} />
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
                <Text fontSize={12} color={theme.textMuted}>
                  Scroll for more galleries
                </Text>
              )}
            </View>
          ) : null}
        </View>
      </AppScrollView>
    </View>
  )
}
