import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import { Text, TextInput, useSafeAreaInsets, View, type TextInputRef } from 'nitro-ui-renderer'
import { AppScrollView, GlassButton, RemoteImage, TapBox, ThumbImage, useTheme } from '../components/ui'
import {
  dismissKeyboard,
  nativeClipboard,
  openExternalUrl,
  shareItem,
  useDuoMetrics,
} from '../services/duo'
import {
  fetchFavoriteCategories,
  fetchGalleryDetail,
  fetchGalleryTorrents,
  getCategoryColor,
  rateGallery,
  saveEHFavorite,
  voteGalleryTag,
  type GalleryDetail,
  type GallerySummary,
  type GalleryTorrent,
} from '../services/ehApi'
import {
  addBlockRule,
  getCookieHeader,
  getReadProgress,
  getWatchedTagColor,
  hasLoggedIn,
  isBookmarked,
  recordHistory,
  setFavoriteCategories,
  toggleBookmark,
  useAppStore,
} from '../services/store'

type ActiveSheet = null | 'favorite' | 'rate' | 'torrents' | 'addTag' | 'more'

const RATING_STARS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]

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
  const [thumbLoadError, setThumbLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rightTab, setRightTab] = useState<'pages' | 'comments'>('pages')

  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null)
  const [actionBanner, setActionBanner] = useState<string | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [favNote, setFavNote] = useState('')
  const [selectedTag, setSelectedTag] = useState<{ ns: string; tag: string } | null>(null)
  const [newTagText, setNewTagText] = useState('')
  const [torrents, setTorrents] = useState<GalleryTorrent[] | null>(null)
  const [loadingTorrents, setLoadingTorrents] = useState(false)
  const newTagRef = useRef<TextInputRef | null>(null)

  const loggedIn = hasLoggedIn(store.settings)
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
  }, [
    summary.gid,
    summary.token,
    store.settings.useExHentai,
    store.settings.redirectToEhOnFallback,
    store.settings.showAllComments,
  ])

  useEffect(() => {
    loadDetail()
  }, [loadDetail])

  const loadNextThumbPage = useCallback(async () => {
    if (!detail || loadingMoreThumbs) return
    if (detail.thumbnails.length >= detail.pageCount) return
    setLoadingMoreThumbs(true)
    setThumbLoadError(null)
    try {
      const more = await fetchGalleryDetail({
        gid: detail.gid,
        token: detail.token,
        thumbPage: detail.loadedThumbPages,
        useEx: store.settings.useExHentai,
        redirectToEhOnFallback: store.settings.redirectToEhOnFallback,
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
      const msg = e instanceof Error ? e.message : String(e)
      setThumbLoadError(msg)
      setActionBanner(`Failed to load more pages: ${msg}`)
    } finally {
      setLoadingMoreThumbs(false)
    }
  }, [detail, loadingMoreThumbs, store.settings.useExHentai, store.settings.redirectToEhOnFallback])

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

  const searchQuery = useCallback(
    (q: string) => {
      navigation.push('BrowseFeed', { search: q })
    },
    [navigation],
  )

  const openLinkedGallery = useCallback(
    (gid: number, token: string, title: string, url: string) => {
      navigation.push('Details', {
        gallery: {
          gid,
          token,
          url,
          title,
          category: detail?.category ?? 'Misc',
          coverUrl: detail?.coverUrl ?? '',
          uploader: detail?.uploader ?? '',
          publishTime: '',
          pageCount: 0,
          rating: 0,
          tags: [],
        },
      })
    },
    [navigation, detail],
  )

  const openSheet = async (sheet: ActiveSheet) => {
    if (activeSheet === sheet) {
      setActiveSheet(null)
      return
    }
    setActiveSheet(sheet)
    setActionBanner(null)
    if (sheet === 'favorite' && loggedIn) {
      fetchFavoriteCategories(store.settings.useExHentai, getCookieHeader())
        .then((cats) => setFavoriteCategories(cats))
        .catch(() => {})
    }
    if (sheet === 'torrents' && detail && torrents === null) {
      setLoadingTorrents(true)
      try {
        const list = await fetchGalleryTorrents({
          gid: detail.gid,
          token: detail.token,
          useEx: store.settings.useExHentai,
          cookieHeader: getCookieHeader(),
        })
        setTorrents(list)
      } catch (e) {
        setActionBanner(`Torrents error: ${e instanceof Error ? e.message : String(e)}`)
      } finally {
        setLoadingTorrents(false)
      }
    }
  }

  const handleSaveEHFavorite = async (favcat: number | 'remove') => {
    if (!detail || actionBusy) return
    setActionBusy(true)
    setActionBanner(null)
    try {
      await saveEHFavorite({
        gid: detail.gid,
        token: detail.token,
        favcat,
        note: favNote,
        useEx: store.settings.useExHentai,
        cookieHeader: getCookieHeader(),
      })
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              favoriteCategory: favcat === 'remove' ? undefined : favcat,
              favoriteName:
                favcat === 'remove' ? undefined : store.favoriteCategories[favcat] ?? `Favorites ${favcat}`,
            }
          : prev,
      )
      setActionBanner(
        favcat === 'remove'
          ? 'Removed from E-Hentai Favorites.'
          : `Saved to ${store.favoriteCategories[favcat] ?? `Favorites ${favcat}`}.`,
      )
      setActiveSheet(null)
    } catch (e) {
      setActionBanner(`Favorite failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setActionBusy(false)
    }
  }

  const handleRate = async (stars: number) => {
    if (actionBusy) return
    if (!detail || !detail.apiUid || !detail.apiKey) {
      setActionBanner('Sign in under Settings → Account & Site to rate galleries.')
      return
    }
    setActionBusy(true)
    setActionBanner(null)
    try {
      const res = await rateGallery({
        gid: detail.gid,
        token: detail.token,
        apiUid: detail.apiUid,
        apiKey: detail.apiKey,
        stars,
        useEx: store.settings.useExHentai,
        cookieHeader: getCookieHeader(),
      })
      if (typeof res.average === 'number') {
        setDetail((prev) => (prev ? { ...prev, rating: res.average! } : prev))
      }
      setActionBanner(`Rated ${stars.toFixed(1)}★ on E-Hentai.`)
      setActiveSheet(null)
    } catch (e) {
      setActionBanner(`Rating failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setActionBusy(false)
    }
  }

  const handleTagVote = async (tagFull: string, vote: 1 | -1) => {
    if (actionBusy) return
    if (!detail || !detail.apiUid || !detail.apiKey) {
      setActionBanner('Sign in to vote on or add tags.')
      return
    }
    setActionBusy(true)
    setActionBanner(null)
    try {
      await voteGalleryTag({
        gid: detail.gid,
        token: detail.token,
        apiUid: detail.apiUid,
        apiKey: detail.apiKey,
        tags: tagFull,
        vote,
        useEx: store.settings.useExHentai,
        cookieHeader: getCookieHeader(),
      })
      setActionBanner(`${vote > 0 ? 'Upvoted / added' : 'Downvoted'} tag "${tagFull}".`)
      setSelectedTag(null)
      setNewTagText('')
      newTagRef.current?.setText('')
      if (activeSheet === 'addTag') {
        setActiveSheet(null)
        loadDetail()
      }
    } catch (e) {
      setActionBanner(`Tag vote failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setActionBusy(false)
    }
  }

  const parentParsed = useMemo(() => {
    if (!detail?.parentUrl) return null
    const m = detail.parentUrl.match(/\/g\/(\d+)\/([0-9a-f]+)/i)
    if (!m) return null
    return { gid: parseInt(m[1], 10), token: m[2], url: detail.parentUrl }
  }, [detail?.parentUrl])

  const infoContent = (
    <View layout={{ gap: 14 }}>
      {/* Cover + Title hero */}
      <View layout={{ flexDirection: 'row', gap: 14 }}>
        <View
          layout={{ width: 112, height: 158, overflow: 'hidden', flexShrink: 0 }}
          style={{ cornerRadius: 12, background: theme.surfaceAlt }}
        >
          <RemoteImage
            url={detail?.coverUrl || summary.coverUrl}
            layout={{ width: 112, height: 158 }}
            resizeMode="cover"
          />
        </View>
        <View layout={{ flex: 1, gap: 5 }}>
          <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <View
              layout={{ paddingHorizontal: 8, paddingVertical: 3 }}
              style={{ cornerRadius: 6, background: getCategoryColor(detail?.category || summary.category) }}
            >
              <Text fontSize={10.5} fontWeight="bold" color="#ffffff">
                {detail?.category || summary.category}
              </Text>
            </View>
            {detail?.favoriteName ? (
              <View
                layout={{ paddingHorizontal: 7, paddingVertical: 3 }}
                style={{ cornerRadius: 6, background: '#ff9500' }}
              >
                <Text fontSize={10} fontWeight="bold" color="#ffffff">
                  {`★ ${detail.favoriteName}`}
                </Text>
              </View>
            ) : null}
          </View>
          <Text fontSize={16} fontWeight="bold" color={theme.text} numberOfLines={3} ellipsizeMode="tail">
            {detail?.title || summary.title}
          </Text>
          {store.settings.showJapaneseTitle && detail?.japaneseTitle && detail.japaneseTitle !== detail.title ? (
            <Text fontSize={12} color={theme.textMuted} numberOfLines={2} ellipsizeMode="tail">
              {detail.japaneseTitle}
            </Text>
          ) : null}
          <TapBox
            onTap={() => {
              const up = detail?.uploader || summary.uploader
              if (up) searchQuery(`uploader:"${up}$"`)
            }}
          >
            <Text fontSize={12} color={theme.textMuted} numberOfLines={1}>
              {`${detail?.uploader || summary.uploader || 'Unknown uploader'} · ${detail?.publishTime || summary.publishTime}`}
            </Text>
          </TapBox>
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
            label={
              detail?.favoriteCategory !== undefined
                ? 'Fav ★'
                : bookmarked
                  ? 'Saved ★'
                  : 'Fav / Save'
            }
            active={detail?.favoriteCategory !== undefined || bookmarked}
            onTap={() => openSheet('favorite')}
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
          <GlassButton
            label={activeSheet === 'more' ? 'More ▲' : 'More'}
            active={activeSheet !== null && activeSheet !== 'favorite'}
            onTap={() => openSheet('more')}
            layout={{ height: 40 }}
          />
        </View>
      </View>

      {/* Action status banner */}
      {actionBanner ? (
        <View
          layout={{ paddingHorizontal: 12, paddingVertical: 9 }}
          style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
        >
          <Text fontSize={12.5} color={theme.accent}>
            {actionBanner}
          </Text>
        </View>
      ) : null}

      {/* More Actions strip: Rate, Torrents, Add Tag, Similar, Uploader, Share */}
      {activeSheet === 'more' ? (
        <View
          layout={{ padding: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
        >
          <GlassButton label="Rate ★" onTap={() => openSheet('rate')} layout={{ height: 34 }} />
          <GlassButton
            label={`Torrents (${detail?.torrentCount ?? 0})`}
            onTap={() => openSheet('torrents')}
            layout={{ height: 34 }}
          />
          <GlassButton label="+ Add Tag" onTap={() => openSheet('addTag')} layout={{ height: 34 }} />
          <GlassButton
            label="Search Similar"
            onTap={() => {
              const clean = (detail?.title || summary.title)
                .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 60)
              if (clean) searchQuery(clean)
            }}
            layout={{ height: 34 }}
          />
          {detail?.uploader ? (
            <GlassButton
              label="Same Uploader"
              onTap={() => searchQuery(`uploader:"${detail.uploader}$"`)}
              layout={{ height: 34 }}
            />
          ) : null}
          <GlassButton
            label="Share Link"
            onTap={() => shareItem(detail?.url || summary.url, false)}
            layout={{ height: 34 }}
          />
        </View>
      ) : null}

      {/* Favorite / Bookmark Picker Sheet */}
      {activeSheet === 'favorite' ? (
        <View
          layout={{ padding: 14, gap: 10 }}
          style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
        >
          <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text fontSize={13.5} fontWeight="bold" color={theme.text}>
              Favorites & Bookmarks
            </Text>
            <TapBox onTap={() => setActiveSheet(null)}>
              <Text fontSize={12.5} color={theme.accent}>
                Done
              </Text>
            </TapBox>
          </View>

          <TapBox
            onTap={() => {
              const saved = toggleBookmark(detail ?? summary)
              setActionBanner(saved ? 'Added to local Bookmarks.' : 'Removed from local Bookmarks.')
            }}
            layout={{ paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-between' }}
            style={{ cornerRadius: 10, background: theme.surfaceAlt }}
          >
            <Text fontSize={13.5} fontWeight="semibold" color={theme.text}>
              {bookmarked ? '★ Remove Local Bookmark' : '☆ Add to Local Bookmarks'}
            </Text>
            <Text fontSize={12} color={theme.textMuted}>
              On-Device
            </Text>
          </TapBox>

          {loggedIn ? (
            <View layout={{ gap: 8 }}>
              <Text fontSize={11.5} fontWeight="semibold" color={theme.textMuted}>
                E-HENTAI ACCOUNT FAVORITES (0–9)
              </Text>
              <View
                layout={{ height: 34, paddingHorizontal: 10, justifyContent: 'center' }}
                style={{ background: theme.surfaceAlt, cornerRadius: 8 }}
              >
                <TextInput
                  defaultValue={favNote}
                  placeholder="Optional favorite note..."
                  onTextChanged={(c) => setFavNote(c.text)}
                  layout={{ flex: 1, height: 32 }}
                />
              </View>
              <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {store.favoriteCategories.map((name, idx) => {
                  const selected = detail?.favoriteCategory === idx
                  return (
                    <TapBox
                      key={idx}
                      onTap={() => handleSaveEHFavorite(idx)}
                      layout={{ paddingHorizontal: 10, paddingVertical: 6 }}
                      style={{
                        cornerRadius: 8,
                        background: selected ? theme.accent : theme.surfaceAlt,
                      }}
                    >
                      <Text
                        fontSize={12}
                        fontWeight="semibold"
                        color={selected ? theme.accentFg : theme.text}
                      >
                        {`${idx}: ${name}`}
                      </Text>
                    </TapBox>
                  )
                })}
                {detail?.favoriteCategory !== undefined ? (
                  <TapBox
                    onTap={() => handleSaveEHFavorite('remove')}
                    layout={{ paddingHorizontal: 10, paddingVertical: 6 }}
                    style={{ cornerRadius: 8, background: 'rgba(255, 59, 48, 0.16)' }}
                  >
                    <Text fontSize={12} fontWeight="semibold" color="#ff453a">
                      Remove from EH Favorites
                    </Text>
                  </TapBox>
                ) : null}
              </View>
            </View>
          ) : (
            <Text fontSize={12} color={theme.textMuted}>
              Sign in under Settings → Account & Site to sync with E-Hentai Favorite categories 0–9.
            </Text>
          )}
        </View>
      ) : null}

      {/* Rate Gallery Sheet */}
      {activeSheet === 'rate' ? (
        <View
          layout={{ padding: 14, gap: 10 }}
          style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
        >
          <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text fontSize={13.5} fontWeight="bold" color={theme.text}>
              Rate This Gallery
            </Text>
            <TapBox onTap={() => setActiveSheet(null)}>
              <Text fontSize={12.5} color={theme.accent}>
                Close
              </Text>
            </TapBox>
          </View>
          <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {RATING_STARS.map((stars) => (
              <TapBox
                key={stars}
                onTap={() => handleRate(stars)}
                layout={{ paddingHorizontal: 10, paddingVertical: 7 }}
                style={{ cornerRadius: 8, background: theme.surfaceAlt }}
              >
                <Text fontSize={12.5} fontWeight="semibold" color={theme.accent}>
                  {`${stars.toFixed(1)}★`}
                </Text>
              </TapBox>
            ))}
          </View>
        </View>
      ) : null}

      {/* Torrents Sheet */}
      {activeSheet === 'torrents' ? (
        <View
          layout={{ padding: 14, gap: 10 }}
          style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
        >
          <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text fontSize={13.5} fontWeight="bold" color={theme.text}>
              {`Torrents (${torrents?.length ?? detail?.torrentCount ?? 0})`}
            </Text>
            <TapBox onTap={() => setActiveSheet(null)}>
              <Text fontSize={12.5} color={theme.accent}>
                Close
              </Text>
            </TapBox>
          </View>
          {loadingTorrents ? (
            <Text fontSize={12.5} color={theme.textMuted}>
              Loading torrents...
            </Text>
          ) : !torrents || torrents.length === 0 ? (
            <Text fontSize={12.5} color={theme.textMuted}>
              No torrents available for this gallery.
            </Text>
          ) : (
            <View layout={{ gap: 10 }}>
              {torrents.map((t) => (
                <View
                  key={t.hash}
                  layout={{ padding: 10, gap: 6 }}
                  style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
                >
                  <Text fontSize={13} fontWeight="semibold" color={theme.text}>
                    {t.name}
                  </Text>
                  <Text fontSize={11.5} color={theme.textMuted}>
                    {`${t.size} · Seeds ${t.seeds} · Peers ${t.peers} · DL ${t.downloads} · ${t.uploader}`}
                  </Text>
                  <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    <TapBox
                      onTap={() => {
                        nativeClipboard.set(t.magnetUrl)
                        setActionBanner('Copied magnet link to clipboard.')
                      }}
                      layout={{ paddingHorizontal: 10, paddingVertical: 5 }}
                      style={{ cornerRadius: 8, background: theme.accent }}
                    >
                      <Text fontSize={12} fontWeight="semibold" color={theme.accentFg}>
                        Copy Magnet
                      </Text>
                    </TapBox>
                    <TapBox
                      onTap={() => shareItem(t.magnetUrl, false)}
                      layout={{ paddingHorizontal: 10, paddingVertical: 5 }}
                      style={{ cornerRadius: 8, background: theme.surface }}
                    >
                      <Text fontSize={12} fontWeight="semibold" color={theme.text}>
                        Share Magnet
                      </Text>
                    </TapBox>
                    <TapBox
                      onTap={() => openExternalUrl(t.torrentUrl)}
                      layout={{ paddingHorizontal: 10, paddingVertical: 5 }}
                      style={{ cornerRadius: 8, background: theme.surface }}
                    >
                      <Text fontSize={12} fontWeight="semibold" color={theme.accent}>
                        .torrent
                      </Text>
                    </TapBox>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      ) : null}

      {/* Add Tag Sheet */}
      {activeSheet === 'addTag' ? (
        <View
          layout={{ padding: 14, gap: 10 }}
          style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
        >
          <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text fontSize={13.5} fontWeight="bold" color={theme.text}>
              Add Tag
            </Text>
            <TapBox onTap={() => setActiveSheet(null)}>
              <Text fontSize={12.5} color={theme.accent}>
                Close
              </Text>
            </TapBox>
          </View>
          <View layout={{ flexDirection: 'row', gap: 8 }}>
            <View
              layout={{ flex: 1, height: 36, paddingHorizontal: 10, justifyContent: 'center' }}
              style={{ background: theme.surfaceAlt, cornerRadius: 8 }}
            >
              <TextInput
                ref={newTagRef as any}
                defaultValue={newTagText}
                placeholder="e.g. female:stockings, other:full color"
                onTextChanged={(c) => setNewTagText(c.text)}
                layout={{ flex: 1, height: 34 }}
              />
            </View>
            <GlassButton
              label={actionBusy ? '...' : 'Submit'}
              active
              onTap={() => {
                dismissKeyboard()
                if (newTagText.trim()) handleTagVote(newTagText.trim(), 1)
              }}
              layout={{ height: 36 }}
            />
          </View>
        </View>
      ) : null}

      {/* Parent / Newer Versions links */}
      {parentParsed || (detail?.newerVersions && detail.newerVersions.length > 0) ? (
        <View
          layout={{ padding: 12, gap: 8 }}
          style={{ background: theme.surface, cornerRadius: 12, borderColor: theme.border }}
        >
          {parentParsed ? (
            <TapBox
              onTap={() =>
                openLinkedGallery(
                  parentParsed.gid,
                  parentParsed.token,
                  `Parent Gallery #${parentParsed.gid}`,
                  parentParsed.url,
                )
              }
            >
              <Text fontSize={12.5} fontWeight="semibold" color={theme.accent}>
                {`↑ View Parent Gallery (#${parentParsed.gid})`}
              </Text>
            </TapBox>
          ) : null}
          {detail?.newerVersions?.map((nv) => (
            <TapBox
              key={nv.gid}
              onTap={() => openLinkedGallery(nv.gid, nv.token, nv.title, nv.url)}
            >
              <Text fontSize={12.5} fontWeight="semibold" color="#34c759" numberOfLines={2}>
                {`★ Newer Version: ${nv.title}${nv.posted ? ` (${nv.posted})` : ''}`}
              </Text>
            </TapBox>
          ))}
        </View>
      ) : null}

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

      {/* Selected Tag Action Bar */}
      {selectedTag ? (
        <View
          layout={{ padding: 12, gap: 8 }}
          style={{ background: theme.surface, cornerRadius: 12, borderColor: theme.border }}
        >
          <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text fontSize={13} fontWeight="bold" color={theme.text}>
              {`${selectedTag.ns}:${selectedTag.tag}`}
            </Text>
            <TapBox onTap={() => setSelectedTag(null)}>
              <Text fontSize={12} color={theme.textMuted}>
                Dismiss
              </Text>
            </TapBox>
          </View>
          <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <GlassButton
              label="Search Tag"
              active
              onTap={() => {
                const q = `${selectedTag.ns}:"${selectedTag.tag}$"`
                setSelectedTag(null)
                searchQuery(q)
              }}
              layout={{ height: 32 }}
            />
            {loggedIn && detail?.apiUid && detail?.apiKey ? (
              <>
                <GlassButton
                  label="Vote Up +"
                  onTap={() => handleTagVote(`${selectedTag.ns}:${selectedTag.tag}`, 1)}
                  layout={{ height: 32 }}
                />
                <GlassButton
                  label="Vote Down −"
                  onTap={() => handleTagVote(`${selectedTag.ns}:${selectedTag.tag}`, -1)}
                  layout={{ height: 32 }}
                />
              </>
            ) : null}
            <GlassButton
              label="Block Locally"
              onTap={() => {
                addBlockRule({
                  target: 'tag',
                  pattern: `${selectedTag.ns}:${selectedTag.tag}`,
                  isRegex: false,
                  enabled: true,
                })
                setActionBanner(`Added local block rule for "${selectedTag.ns}:${selectedTag.tag}".`)
                setSelectedTag(null)
              }}
              layout={{ height: 32 }}
            />
          </View>
        </View>
      ) : null}

      {/* Tag Matrix */}
      {detail && Object.keys(detail.tagsByNamespace).length > 0 ? (
        <View layout={{ gap: 8, paddingTop: 6 }} style={{ borderColor: theme.border }}>
          {Object.entries(detail.tagsByNamespace).map(([ns, tags]) => (
            <View key={ns} layout={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <View layout={{ width: 68, paddingTop: 4 }}>
                <Text fontSize={11.5} fontWeight="semibold" color={theme.textMuted} numberOfLines={1}>
                  {ns}
                </Text>
              </View>
              <View layout={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {tags.map((tag) => {
                  const full = `${ns}:${tag}`
                  const watchedColor = getWatchedTagColor(full, store.myTags)
                  const isSel = selectedTag?.ns === ns && selectedTag?.tag === tag
                  return (
                    <TapBox
                      key={full}
                      onTap={() => setSelectedTag(isSel ? null : { ns, tag })}
                      layout={{ paddingHorizontal: 9, paddingVertical: 4 }}
                      style={{
                        cornerRadius: 8,
                        background: isSel
                          ? theme.accent
                          : watchedColor
                            ? watchedColor
                            : theme.surfaceAlt,
                        borderColor: theme.border,
                      }}
                    >
                      <Text
                        fontSize={11.5}
                        fontWeight="medium"
                        color={isSel || watchedColor ? '#ffffff' : theme.text}
                      >
                        {tag}
                      </Text>
                    </TapBox>
                  )
                })}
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
                    <ThumbImage thumb={t} layout={{ width: thumbW, height: thumbH }} />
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
          <View layout={{ alignItems: 'center', paddingTop: 8, gap: 6 }}>
            {thumbLoadError ? (
              <Text fontSize={12} color="#e05c5c">
                {thumbLoadError}
              </Text>
            ) : null}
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
        <View layout={{ paddingVertical: 28, alignItems: 'center', gap: 10 }}>
          <Text fontSize={13} color={theme.textMuted}>
            No comments yet.
          </Text>
          {detail ? (
            <GlassButton
              label="Open Comments"
              onTap={() => navigation.navigate('GalleryComments', { detail })}
            />
          ) : null}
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
        {detail ? (
          <GlassButton
            label="Post / Vote / View All Comments"
            onTap={() => navigation.navigate('GalleryComments', { detail })}
            layout={{ alignSelf: 'center', marginTop: 4 }}
          />
        ) : null}
      </View>
    )
  }, [detail, navigation, theme])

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
        <View layout={{ width: leftW, flexShrink: 0 }}>
          <AppScrollView contentInsetAdjustmentBehavior="automatic" layout={{ flex: 1 }}>
            <View layout={{ padding: 16, paddingBottom: insets.bottom + 28 }}>{infoContent}</View>
          </AppScrollView>
        </View>

        <View
          layout={{ width: foldGap }}
          style={{ background: duo.verticalFold ? '#000000' : theme.border }}
        />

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
        </View>
      </AppScrollView>
    </View>
  )
}
