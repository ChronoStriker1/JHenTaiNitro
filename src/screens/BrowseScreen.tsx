import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import {
  Text,
  TextInput,
  useSafeAreaInsets,
  View,
  type TextInputRef,
} from 'nitro-ui-renderer'
import {
  AppScrollView,
  GalleryCoverCard,
  GalleryListRow,
  GlassButton,
  TapBox,
  useTheme,
} from '../components/ui'
import {
  dismissKeyboard,
  pickImageBase64,
  useDuoMetrics,
  useScrollDirection,
  useScrollNearBottom,
} from '../services/duo'
import {
  countActiveFilters,
  extractActiveSearchToken,
  extractTagsFromSearchHistory,
  fetchFavoriteCategories,
  fetchFeed,
  fetchTagSuggestions,
  formatTagForSearch,
  searchByImageBase64,
  suggestTags,
  type FeedSource,
  type GallerySummary,
  type RanklistType,
  type SearchFilters,
} from '../services/ehApi'
import {
  addQuickSearch,
  addSearchHistory,
  clearSearchHistory,
  getCookieHeader,
  getWatchedTagColor,
  hasLoggedIn,
  isGalleryBlocked,
  removeQuickSearch,
  removeSearchHistory,
  resetFilters,
  setFavoriteCategories,
  updateFilters,
  useAppStore,
} from '../services/store'

const BASE_SOURCES: { key: FeedSource; label: string }[] = [
  { key: 'popular', label: 'Popular' },
  { key: 'latest', label: 'Latest' },
  { key: 'ranklist', label: 'Ranklist' },
  { key: 'manga', label: 'Manga' },
  { key: 'doujinshi', label: 'Doujinshi' },
  { key: 'artistcg', label: 'Artist CG' },
]

const AUTH_SOURCES: { key: FeedSource; label: string }[] = [
  { key: 'watched', label: 'Watched' },
  { key: 'favorites', label: 'Favorites' },
]

const RANKLIST_OPTIONS: { key: RanklistType; label: string }[] = [
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'month', label: 'Past Month' },
  { key: 'year', label: 'Past Year' },
  { key: 'all', label: 'All-Time' },
]

const JUMP_PRESETS: { value: string; label: string }[] = [
  { value: '', label: 'Latest' },
  { value: '1d', label: '-1 Day' },
  { value: '1w', label: '-1 Week' },
  { value: '1m', label: '-1 Month' },
  { value: '6m', label: '-6 Months' },
  { value: '1y', label: '-1 Year' },
]

const NAMESPACE_BADGE_COLORS: Record<string, string> = {
  artist: '#ff9500',
  group: '#ff9f0a',
  parody: '#af52de',
  character: '#5856d6',
  female: '#ff2d55',
  male: '#007aff',
  mixed: '#32ade6',
  language: '#34c759',
  other: '#8e8e93',
  cosplayer: '#00c7be',
}

export function BrowseScreen() {
  const theme = useTheme()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const store = useAppStore()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()

  const initialSearch: string = route.params?.search ?? ''
  const [source, setSource] = useState<FeedSource>(
    initialSearch ? 'latest' : store.settings.defaultFeed || 'popular',
  )
  const [ranklistType, setRanklistType] = useState<RanklistType>('yesterday')
  const [favcat, setFavcat] = useState<number | undefined>(undefined)
  const [jumpDate, setJumpDate] = useState<string>('')
  const [searchText, setSearchText] = useState(initialSearch)
  const [searchDefaultValue, setSearchDefaultValue] = useState(initialSearch)
  const [searchInputKey, setSearchInputKey] = useState(0)
  const [committedSearch, setCommittedSearch] = useState(initialSearch)
  const [imageSearchLabel, setImageSearchLabel] = useState<string | null>(null)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [searchBarVisible, setSearchBarVisible] = useState(true)
  const [suggestionsHidden, setSuggestionsHidden] = useState(false)
  const [liveSuggestions, setLiveSuggestions] = useState<string[]>([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [quickName, setQuickName] = useState('')
  const [customJump, setCustomJump] = useState('')
  const [galleries, setGalleries] = useState<GallerySummary[]>([])
  const [nextGid, setNextGid] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const searchInputRef = useRef<TextInputRef | null>(null)
  const quickNameRef = useRef<TextInputRef | null>(null)
  const requestIdRef = useRef(0)
  const suggestReqIdRef = useRef(0)
  const [isFocused, setIsFocused] = useState<boolean>(() => navigation.isFocused?.() ?? true)
  const isFocusedRef = useRef<boolean>(isFocused)
  isFocusedRef.current = isFocused

  useEffect(() => {
    const current = navigation.isFocused?.() ?? true
    isFocusedRef.current = current
    setIsFocused(current)
    const unsubFocus = navigation.addListener?.('focus', () => {
      isFocusedRef.current = true
      setIsFocused(true)
    })
    const unsubBlur = navigation.addListener?.('blur', () => {
      isFocusedRef.current = false
      setIsFocused(false)
    })
    return () => {
      unsubFocus?.()
      unsubBlur?.()
    }
  }, [navigation])

  const activeFilterCount = countActiveFilters(store.filters)
  const loggedIn = hasLoggedIn(store.settings)
  const visibleSources = loggedIn ? [...BASE_SOURCES, ...AUTH_SOURCES] : BASE_SOURCES
  const filtersSignature = JSON.stringify(store.filters)

  const extraAutocompleteTags = useMemo(
    () => [
      ...store.myTags.map((t) => t.tag),
      ...extractTagsFromSearchHistory(store.searchHistory),
    ],
    [store.myTags, store.searchHistory],
  )
  const activeToken = useMemo(() => extractActiveSearchToken(searchText), [searchText])
  const localSuggestions = useMemo(
    () => suggestTags(searchText, extraAutocompleteTags),
    [searchText, extraAutocompleteTags],
  )

  // Live predictive tag suggestions via E-Hentai tagsuggest API (debounced)
  useEffect(() => {
    if (suggestionsHidden || activeToken.clean.length < 2) {
      setLiveSuggestions([])
      setLoadingSuggestions(false)
      return
    }
    const reqId = ++suggestReqIdRef.current
    setLoadingSuggestions(true)
    const timer = setTimeout(() => {
      fetchTagSuggestions(searchText)
        .then((tags) => {
          if (reqId !== suggestReqIdRef.current) return
          setLiveSuggestions(tags)
        })
        .catch(() => {
          if (reqId !== suggestReqIdRef.current) return
          setLiveSuggestions([])
        })
        .finally(() => {
          if (reqId === suggestReqIdRef.current) {
            setLoadingSuggestions(false)
          }
        })
    }, 160)
    return () => clearTimeout(timer)
  }, [searchText, activeToken.clean, suggestionsHidden])

  const mergedSuggestions = useMemo(() => {
    if (suggestionsHidden || activeToken.clean.length < 2) return []
    const out: string[] = []
    const seen = new Set<string>()
    for (const tag of [...liveSuggestions, ...localSuggestions]) {
      const key = tag.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(tag)
      if (out.length >= 10) break
    }
    return out
  }, [liveSuggestions, localSuggestions, suggestionsHidden, activeToken.clean])

  const showSuggestionsPanel =
    !suggestionsHidden &&
    activeToken.clean.length >= 2 &&
    (mergedSuggestions.length > 0 || loadingSuggestions)

  // Hide sticky search bar when scrolling down; always reveal when scrolling up or at top
  useScrollDirection(isFocused && !toolsOpen && !showSuggestionsPanel, (dir) => {
    if (dir === 'down') {
      setSearchBarVisible(false)
    } else {
      setSearchBarVisible(true)
    }
  })

  useEffect(() => {
    if (isFocused) {
      setSearchBarVisible(true)
    }
  }, [isFocused])

  // Refresh E-Hentai favorite category labels when switching to Favorites
  useEffect(() => {
    if (source === 'favorites' && loggedIn) {
      fetchFavoriteCategories(store.settings.useExHentai, getCookieHeader())
        .then((cats) => setFavoriteCategories(cats))
        .catch(() => {})
    }
  }, [source, loggedIn, store.settings.useExHentai])

  const loadFeed = useCallback(
    async (opts: {
      reset: boolean
      next?: string
      src?: FeedSource
      query?: string
      filters?: SearchFilters
      rank?: RanklistType
      fav?: number
      jump?: string
    }) => {
      const reqId = ++requestIdRef.current
      const targetSource = opts.src ?? source
      const targetQuery = opts.query ?? committedSearch
      const targetFilters = opts.filters ?? store.filters
      const targetRank = opts.rank ?? ranklistType
      const targetFav = opts.fav !== undefined ? opts.fav : favcat
      const targetJump = opts.jump !== undefined ? opts.jump : jumpDate

      if (opts.reset) {
        setLoading(true)
        setLoadingMore(false)
        setGalleries([])
        setNextGid(undefined)
        setError(null)
        setImageSearchLabel(null)
      } else {
        setLoadingMore(true)
        setError(null)
      }
      try {
        const res = await fetchFeed({
          source: targetSource,
          search: targetQuery,
          filters: targetFilters,
          nextGid: opts.reset ? undefined : opts.next,
          ranklistType: targetRank,
          favcat: targetFav,
          jumpDate: targetJump || undefined,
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
    [
      source,
      committedSearch,
      filtersSignature,
      ranklistType,
      favcat,
      jumpDate,
      store.settings.useExHentai,
    ],
  )

  useEffect(() => {
    loadFeed({
      reset: true,
      src: source,
      query: committedSearch,
      filters: store.filters,
      rank: ranklistType,
      fav: favcat,
      jump: jumpDate,
    })
  }, [
    source,
    committedSearch,
    filtersSignature,
    ranklistType,
    favcat,
    jumpDate,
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

  // Apply local block rules
  const { visibleGalleries, blockedCount } = useMemo(() => {
    if (store.blockRules.length === 0) {
      return { visibleGalleries: galleries, blockedCount: 0 }
    }
    const kept: GallerySummary[] = []
    let hidden = 0
    for (const g of galleries) {
      if (isGalleryBlocked(g, store.blockRules)) {
        hidden += 1
      } else {
        kept.push(g)
      }
    }
    return { visibleGalleries: kept, blockedCount: hidden }
  }, [galleries, store.blockRules])

  const offlineGidSet = useMemo(
    () =>
      new Set(
        store.offlineGalleries
          .filter((g) => g.status === 'completed')
          .map((g) => g.gid),
      ),
    [store.offlineGalleries],
  )

  const findWatchedColor = useCallback(
    (g: GallerySummary): string | undefined => {
      if (store.myTags.length === 0 || g.tags.length === 0) return undefined
      for (const tag of g.tags) {
        const c = getWatchedTagColor(tag, store.myTags)
        if (c) return c
      }
      return undefined
    },
    [store.myTags],
  )

  // Auto-load next page when scrolling near bottom
  useScrollNearBottom(
    Boolean(
      isFocused &&
        store.settings.autoLoadMore &&
        !imageSearchLabel &&
        !error &&
        nextGid &&
        !loading &&
        !loadingMore &&
        galleries.length > 0,
    ),
    () => {
      if (
        isFocusedRef.current &&
        !error &&
        nextGid &&
        !loading &&
        !loadingMore &&
        !imageSearchLabel
      ) {
        loadFeed({ reset: false, next: nextGid })
      }
    },
  )

  // Compute fold-aware grid metrics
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
    for (let i = 0; i < visibleGalleries.length; i += cols) {
      out.push(visibleGalleries.slice(i, i + cols))
    }
    return out
  }, [visibleGalleries, cols])

  const setNativeSearchText = useCallback((next: string, forceRemount = false) => {
    setSearchText(next)
    setSearchDefaultValue(next)
    try {
      searchInputRef.current?.setText(next)
    } catch {
      // ignore if ref not mounted
    }
    if (forceRemount) {
      setSearchInputKey((k) => k + 1)
    }
  }, [])

  const handleClearSearch = useCallback(() => {
    try {
      searchInputRef.current?.blur()
    } catch {
      // ignore
    }
    dismissKeyboard()
    const shouldReloadFeed = Boolean(imageSearchLabel) && !committedSearch
    setLiveSuggestions([])
    setSuggestionsHidden(true)
    setNativeSearchText('', true)
    setCommittedSearch('')
    setImageSearchLabel(null)
    setSearchBarVisible(true)
    if (shouldReloadFeed) {
      void loadFeed({ reset: true, query: '' })
    }
  }, [setNativeSearchText, imageSearchLabel, committedSearch, loadFeed])

  const submitQuery = useCallback(
    (q: string) => {
      const trimmed = q.trim()
      try {
        searchInputRef.current?.blur()
      } catch {
        // ignore
      }
      dismissKeyboard()
      if (trimmed) {
        addSearchHistory(trimmed)
      }
      setSuggestionsHidden(true)
      setLiveSuggestions([])
      setNativeSearchText(trimmed, trimmed === '')
      setCommittedSearch(trimmed)
      setToolsOpen(false)
      setSearchBarVisible(true)
    },
    [setNativeSearchText],
  )

  const applyTagSuggestion = useCallback(
    (tag: string) => {
      const token = extractActiveSearchToken(searchText)
      const formatted = formatTagForSearch(tag, token.operator)
      const suffix = tag.endsWith(':') ? '' : ' '
      const nextText = `${token.prefixText}${formatted}${suffix}`
      setLiveSuggestions([])
      setSuggestionsHidden(!tag.endsWith(':'))
      setNativeSearchText(nextText, true)
    },
    [searchText, setNativeSearchText],
  )

  const handleImageSearch = useCallback(async () => {
    dismissKeyboard()
    setToolsOpen(false)
    const base64 = await pickImageBase64()
    if (!base64) return
    const reqId = ++requestIdRef.current
    setLoading(true)
    setGalleries([])
    setError(null)
    setNextGid(undefined)
    setImageSearchLabel('Visual Image Search Results')
    setSearchBarVisible(true)
    try {
      const res = await searchByImageBase64({
        base64Jpeg: base64,
        similar: true,
        coversOnly: false,
        expunged: store.filters.onlySearchExpunged,
        useEx: store.settings.useExHentai,
        cookieHeader: getCookieHeader(),
      })
      if (reqId !== requestIdRef.current) return
      setGalleries(res.galleries)
      setNextGid(res.nextGid)
    } catch (e) {
      if (reqId !== requestIdRef.current) return
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (reqId === requestIdRef.current) setLoading(false)
    }
  }, [store.filters.onlySearchExpunged, store.settings.useExHentai])

  const hasAnySearchOrClearable =
    searchText.length > 0 || committedSearch.length > 0 || Boolean(imageSearchLabel)
  const shouldShowStickyHeader = searchBarVisible || toolsOpen || showSuggestionsPanel

  return (
    <View
      layout={{
        flex: 1,
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      style={{ background: theme.bg }}
    >
      {/* Sticky Search Header: hides when scrolling down, always reappears when scrolling up */}
      {shouldShowStickyHeader ? (
        <View
          layout={{
            paddingHorizontal: horizontalPad,
            paddingTop: 6,
            paddingBottom: 10,
            gap: 8,
          }}
          style={{ background: theme.bg, borderColor: theme.border }}
        >
          {/* Search input + Clear + Tools + Filters + Go */}
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View
              layout={{
                flex: 1,
                height: 40,
                flexDirection: 'row',
                alignItems: 'center',
                paddingLeft: 12,
                paddingRight: 8,
                gap: 6,
              }}
              style={{
                background: theme.surface,
                cornerRadius: 14,
                borderColor: theme.border,
              }}
            >
              <TextInput
                key={searchInputKey}
                ref={searchInputRef as any}
                defaultValue={searchDefaultValue}
                placeholder="Search tags, artist, or title..."
                onTextChanged={(c) => {
                  setSearchText(c.text)
                  setSuggestionsHidden(false)
                  setSearchBarVisible(true)
                }}
                layout={{ flex: 1, height: 38 }}
              />
              {searchText.length > 0 ? (
                <TapBox
                  onTap={handleClearSearch}
                  layout={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}
                  style={{ cornerRadius: 11, background: theme.surfaceAlt }}
                >
                  <Text fontSize={12} fontWeight="bold" color={theme.textMuted}>
                    ✕
                  </Text>
                </TapBox>
              ) : null}
            </View>
            <GlassButton
              label={toolsOpen ? 'Tools ▲' : 'Tools'}
              active={toolsOpen || Boolean(jumpDate)}
              onTap={() => {
                dismissKeyboard()
                setSuggestionsHidden(true)
                setToolsOpen((v) => !v)
              }}
              layout={{ height: 40 }}
            />
            <GlassButton
              label={activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}
              active={activeFilterCount > 0}
              onTap={() => {
                dismissKeyboard()
                navigation.navigate('Filters')
              }}
              layout={{ height: 40 }}
            />
            <GlassButton label="Go" active onTap={() => submitQuery(searchText)} layout={{ height: 40 }} />
            {hasAnySearchOrClearable ? (
              <GlassButton label="Clear" onTap={handleClearSearch} layout={{ height: 40 }} />
            ) : null}
          </View>

          {/* Live Predictive Tag Suggestions */}
          {showSuggestionsPanel ? (
            <View
              layout={{ padding: 10, gap: 8 }}
              style={{ background: theme.surface, cornerRadius: 12, borderColor: theme.border }}
            >
              <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text fontSize={11} fontWeight="semibold" color={theme.textMuted}>
                  {loadingSuggestions && mergedSuggestions.length === 0
                    ? `SEARCHING E-HENTAI TAGS FOR “${activeToken.clean}”...`
                    : `PREDICTED TAGS · TAP TO FILL`}
                </Text>
                <TapBox onTap={() => setSuggestionsHidden(true)} layout={{ paddingHorizontal: 6, paddingVertical: 2 }}>
                  <Text fontSize={11.5} color={theme.accent}>
                    Hide
                  </Text>
                </TapBox>
              </View>
              {mergedSuggestions.length > 0 ? (
                <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {mergedSuggestions.map((tag) => {
                    const colonIdx = tag.indexOf(':')
                    const ns = colonIdx > 0 ? tag.slice(0, colonIdx) : ''
                    const name = colonIdx > 0 ? tag.slice(colonIdx + 1) : tag
                    const badgeColor = NAMESPACE_BADGE_COLORS[ns] ?? theme.accent
                    return (
                      <TapBox
                        key={tag}
                        onTap={() => applyTagSuggestion(tag)}
                        layout={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingHorizontal: 9,
                          paddingVertical: 5,
                        }}
                        style={{ cornerRadius: 9, background: theme.surfaceAlt }}
                      >
                        {ns ? (
                          <View
                            layout={{ paddingHorizontal: 5, paddingVertical: 1 }}
                            style={{ cornerRadius: 5, background: badgeColor }}
                          >
                            <Text fontSize={10} fontWeight="bold" color="#ffffff">
                              {ns}
                            </Text>
                          </View>
                        ) : null}
                        <Text fontSize={12.5} fontWeight="medium" color={theme.text}>
                          {name || tag}
                        </Text>
                      </TapBox>
                    )
                  })}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Search Tools Drawer */}
          {toolsOpen ? (
            <View
              layout={{ padding: 14, gap: 14 }}
              style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
            >
              <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <GlassButton
                  label="Search by Image (Photos)"
                  active
                  onTap={handleImageSearch}
                  layout={{ height: 36 }}
                />
                <TapBox
                  onTap={() => {
                    const label = quickName.trim() || searchText.trim() || committedSearch || 'Quick Search'
                    addQuickSearch(label, searchText.trim() || committedSearch, store.filters)
                    setQuickName('')
                    quickNameRef.current?.setText('')
                  }}
                  layout={{ paddingHorizontal: 12, height: 36, justifyContent: 'center' }}
                  style={{ cornerRadius: 12, background: theme.surfaceAlt }}
                >
                  <Text fontSize={12.5} fontWeight="semibold" color={theme.accent}>
                    + Save Quick Search
                  </Text>
                </TapBox>
              </View>

              <View layout={{ gap: 6 }}>
                <Text fontSize={11.5} fontWeight="semibold" color={theme.textMuted}>
                  QUICK SEARCH PRESETS
                </Text>
                <View
                  layout={{ height: 34, paddingHorizontal: 10, justifyContent: 'center' }}
                  style={{ background: theme.surfaceAlt, cornerRadius: 8 }}
                >
                  <TextInput
                    ref={quickNameRef as any}
                    defaultValue={quickName}
                    placeholder="Preset label (optional)..."
                    onTextChanged={(c) => setQuickName(c.text)}
                    layout={{ flex: 1, height: 32 }}
                  />
                </View>
                {store.quickSearches.length === 0 ? (
                  <Text fontSize={12} color={theme.textMuted}>
                    No saved presets yet. Set a query or filters and tap + Save Quick Search.
                  </Text>
                ) : (
                  <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {store.quickSearches.map((qs) => (
                      <View
                        key={qs.id}
                        layout={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 10, paddingRight: 6, paddingVertical: 5 }}
                        style={{ cornerRadius: 10, background: theme.surfaceAlt }}
                      >
                        <TapBox
                          onTap={() => {
                            updateFilters(qs.filters)
                            submitQuery(qs.query)
                          }}
                        >
                          <Text fontSize={12.5} fontWeight="semibold" color={theme.text}>
                            {qs.name}
                          </Text>
                        </TapBox>
                        <TapBox onTap={() => removeQuickSearch(qs.id)} layout={{ paddingHorizontal: 4 }}>
                          <Text fontSize={12} color={theme.textMuted}>
                            ✕
                          </Text>
                        </TapBox>
                      </View>
                    ))}
                  </View>
                )}
              </View>

              {store.searchHistory.length > 0 ? (
                <View layout={{ gap: 6 }}>
                  <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text fontSize={11.5} fontWeight="semibold" color={theme.textMuted}>
                      RECENT SEARCHES
                    </Text>
                    <TapBox onTap={clearSearchHistory}>
                      <Text fontSize={11.5} color="#ff453a">
                        Clear All
                      </Text>
                    </TapBox>
                  </View>
                  <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {store.searchHistory.slice(0, 12).map((q) => (
                      <View
                        key={q}
                        layout={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 10, paddingRight: 6, paddingVertical: 5 }}
                        style={{ cornerRadius: 10, background: theme.surfaceAlt }}
                      >
                        <TapBox onTap={() => submitQuery(q)}>
                          <Text fontSize={12} color={theme.text}>
                            {q}
                          </Text>
                        </TapBox>
                        <TapBox onTap={() => removeSearchHistory(q)} layout={{ paddingHorizontal: 4 }}>
                          <Text fontSize={11} color={theme.textMuted}>
                            ✕
                          </Text>
                        </TapBox>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              <View layout={{ gap: 6 }}>
                <Text fontSize={11.5} fontWeight="semibold" color={theme.textMuted}>
                  JUMP TO DATE (ON INDEX / SEARCH / FAVORITES)
                </Text>
                <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {JUMP_PRESETS.map((jp) => (
                    <TapBox
                      key={jp.label}
                      onTap={() => {
                        if (source === 'popular' && jp.value) setSource('latest')
                        setJumpDate(jp.value)
                        setToolsOpen(false)
                      }}
                      layout={{ paddingHorizontal: 10, paddingVertical: 6 }}
                      style={{
                        cornerRadius: 8,
                        background: jumpDate === jp.value ? theme.accent : theme.surfaceAlt,
                      }}
                    >
                      <Text
                        fontSize={12}
                        fontWeight="semibold"
                        color={jumpDate === jp.value ? theme.accentFg : theme.text}
                      >
                        {jp.label}
                      </Text>
                    </TapBox>
                  ))}
                </View>
                <View layout={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <View
                    layout={{ flex: 1, height: 34, paddingHorizontal: 10, justifyContent: 'center' }}
                    style={{ background: theme.surfaceAlt, cornerRadius: 8 }}
                  >
                    <TextInput
                      defaultValue={customJump}
                      placeholder="YYYY-MM-DD (e.g. 2024-06-01)"
                      onTextChanged={(c) => setCustomJump(c.text)}
                      layout={{ flex: 1, height: 32 }}
                    />
                  </View>
                  <GlassButton
                    label="Jump"
                    onTap={() => {
                      dismissKeyboard()
                      if (customJump.trim()) {
                        if (source === 'popular') setSource('latest')
                        setJumpDate(customJump.trim())
                        setToolsOpen(false)
                      }
                    }}
                    layout={{ height: 34 }}
                  />
                </View>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Scrollable Gallery Wall */}
      <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
        <View
          layout={{
            paddingHorizontal: horizontalPad,
            paddingTop: 6,
            paddingBottom: insets.bottom + 28,
            gap: 12,
          }}
        >
          {/* Compact active-filter / jump / block indicator bar */}
          {activeFilterCount > 0 || jumpDate || blockedCount > 0 ? (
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
                {[
                  store.filters.languages.length > 0
                    ? `Languages: ${store.filters.languages.join(', ')}`
                    : activeFilterCount > 0
                      ? `${activeFilterCount} filter${activeFilterCount > 1 ? 's' : ''}`
                      : '',
                  jumpDate ? `Jump: ${jumpDate}` : '',
                  blockedCount > 0 ? `${blockedCount} blocked` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {activeFilterCount > 0 || jumpDate ? (
                <TapBox
                  onTap={() => {
                    resetFilters()
                    setJumpDate('')
                  }}
                  layout={{ paddingHorizontal: 8, paddingVertical: 4 }}
                  style={{ cornerRadius: 8, background: theme.surfaceAlt }}
                >
                  <Text fontSize={12} fontWeight="semibold" color={theme.accent}>
                    Reset
                  </Text>
                </TapBox>
              ) : null}
            </View>
          ) : null}

          {/* Source filter chips */}
          {!committedSearch && !imageSearchLabel ? (
            <View layout={{ gap: 8 }}>
              <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {visibleSources.map((s) => (
                  <TapBox
                    key={s.key}
                    onTap={() => {
                      setSource(s.key)
                      if (s.key !== 'favorites') setFavcat(undefined)
                    }}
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

              {/* Ranklist period selector */}
              {source === 'ranklist' ? (
                <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {RANKLIST_OPTIONS.map((r) => (
                    <TapBox
                      key={r.key}
                      onTap={() => setRanklistType(r.key)}
                      layout={{ paddingHorizontal: 10, paddingVertical: 5 }}
                      style={{
                        cornerRadius: 10,
                        background: ranklistType === r.key ? theme.accent : theme.surfaceAlt,
                      }}
                    >
                      <Text
                        fontSize={12}
                        fontWeight="semibold"
                        color={ranklistType === r.key ? theme.accentFg : theme.textMuted}
                      >
                        {r.label}
                      </Text>
                    </TapBox>
                  ))}
                </View>
              ) : null}

              {/* E-Hentai Favorite Category (0-9) selector */}
              {source === 'favorites' ? (
                <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <TapBox
                    onTap={() => setFavcat(undefined)}
                    layout={{ paddingHorizontal: 10, paddingVertical: 5 }}
                    style={{
                      cornerRadius: 10,
                      background: favcat === undefined ? theme.accent : theme.surfaceAlt,
                    }}
                  >
                    <Text
                      fontSize={11.5}
                      fontWeight="semibold"
                      color={favcat === undefined ? theme.accentFg : theme.textMuted}
                    >
                      All Categories
                    </Text>
                  </TapBox>
                  {store.favoriteCategories.map((name, idx) => (
                    <TapBox
                      key={idx}
                      onTap={() => setFavcat(idx)}
                      layout={{ paddingHorizontal: 10, paddingVertical: 5 }}
                      style={{
                        cornerRadius: 10,
                        background: favcat === idx ? theme.accent : theme.surfaceAlt,
                      }}
                    >
                      <Text
                        fontSize={11.5}
                        fontWeight="semibold"
                        color={favcat === idx ? theme.accentFg : theme.textMuted}
                      >
                        {`${idx}: ${name}`}
                      </Text>
                    </TapBox>
                  ))}
                </View>
              ) : null}
            </View>
          ) : (
            <Text fontSize={13} fontWeight="semibold" color={theme.textMuted}>
              {imageSearchLabel ? imageSearchLabel : `Results for “${committedSearch}”`}
            </Text>
          )}

          {/* Status states */}
          {loading && visibleGalleries.length === 0 ? (
            <View layout={{ paddingVertical: 60, alignItems: 'center' }}>
              <Text fontSize={14} color={theme.textMuted}>
                {`Loading galleries from ${store.settings.useExHentai ? 'ExHentai' : 'E-Hentai'}...`}
              </Text>
            </View>
          ) : error && visibleGalleries.length === 0 ? (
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
          ) : !loading && visibleGalleries.length === 0 ? (
            <View
              layout={{ padding: 24, gap: 10, alignItems: 'center' }}
              style={{ background: theme.surface, cornerRadius: 14 }}
            >
              <Text fontSize={14} fontWeight="semibold" color={theme.text}>
                No galleries matched your filters
              </Text>
              {activeFilterCount > 0 || jumpDate ? (
                <GlassButton
                  label="Reset Filters"
                  active
                  onTap={() => {
                    resetFilters()
                    setJumpDate('')
                  }}
                />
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
                          watchedColor={findWatchedColor(gallery)}
                          isOffline={offlineGidSet.has(gallery.gid)}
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
              {visibleGalleries.map((gallery) => (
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
            <View layout={{ alignItems: 'center', paddingVertical: 14, gap: 8 }}>
              {loadingMore ? (
                <Text fontSize={13} color={theme.textMuted}>
                  Loading next page...
                </Text>
              ) : error ? (
                <View
                  layout={{ padding: 14, gap: 8, alignItems: 'center', width: '100%' }}
                  style={{ background: theme.surface, cornerRadius: 12 }}
                >
                  <Text fontSize={12.5} color="#ff453a">
                    {`Could not load next page: ${error}`}
                  </Text>
                  <GlassButton
                    label="Retry Next Page"
                    active
                    onTap={() => loadFeed({ reset: false, next: nextGid })}
                    layout={{ paddingHorizontal: 18, paddingVertical: 8 }}
                  />
                </View>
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
