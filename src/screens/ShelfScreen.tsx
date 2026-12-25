import { useEffect, useMemo, useState } from 'react'
import { useNavigation } from 'nitro-ui-navigation'
import { Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { AppScrollView, GalleryCoverCard, GlassButton, RemoteImage, TapBox, useTheme } from '../components/ui'
import {
  deleteOfflineDownload,
  pauseOfflineDownload,
  resumeOfflineDownload,
} from '../services/downloadManager'
import { useDuoMetrics } from '../services/duo'
import { getCategoryColor, type GallerySummary } from '../services/ehApi'
import {
  getReadProgress,
  offlineRecordToDetail,
  useAppStore,
  type OfflineGalleryRecord,
} from '../services/store'

export function ShelfScreen() {
  const theme = useTheme()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const store = useAppStore()
  const navigation = useNavigation<any>()

  const [selectedGroup, setSelectedGroup] = useState<string>('All')
  const [rightPaneTab, setRightPaneTab] = useState<'downloads' | 'history'>('downloads')

  const openDetails = (gallery: GallerySummary) => {
    navigation.navigate('ShelfDetails', { gallery })
  }

  const openOfflineReader = (rec: OfflineGalleryRecord) => {
    const detail = offlineRecordToDetail(rec)
    const startIdx = getReadProgress(rec.gid)
    navigation.navigate('Reader', {
      detail,
      initialIndex: Math.max(0, Math.min(startIdx, Math.max(0, detail.pageCount - 1))),
    })
  }

  const downloadGroups = useMemo(() => {
    const groups = new Set<string>()
    for (const d of store.offlineGalleries) {
      groups.add(d.group || 'Default')
    }
    return ['All', ...Array.from(groups)]
  }, [store.offlineGalleries])

  const effectiveGroup = downloadGroups.includes(selectedGroup) ? selectedGroup : 'All'

  useEffect(() => {
    if (!downloadGroups.includes(selectedGroup)) {
      setSelectedGroup('All')
    }
  }, [downloadGroups, selectedGroup])

  const filteredDownloads = useMemo(() => {
    if (effectiveGroup === 'All') return store.offlineGalleries
    return store.offlineGalleries.filter((d) => (d.group || 'Default') === effectiveGroup)
  }, [store.offlineGalleries, effectiveGroup])

  const latest = store.history[0]
  const restHistory = store.history.slice(1)

  const continueHero = latest ? (
    <TapBox
      onTap={() => openDetails(latest)}
      layout={{ padding: 14, flexDirection: 'row', gap: 14, alignItems: 'center' }}
      style={{ background: theme.surface, cornerRadius: 16, borderColor: theme.border }}
    >
      <RemoteImage
        url={latest.coverUrl}
        layout={{ width: 82, height: 116 }}
        style={{ cornerRadius: 10 }}
        resizeMode="cover"
      />
      <View layout={{ flex: 1, gap: 6 }}>
        <View
          layout={{ alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 2 }}
          style={{ cornerRadius: 6, background: getCategoryColor(latest.category) }}
        >
          <Text fontSize={10} fontWeight="bold" color="#ffffff">
            {latest.category}
          </Text>
        </View>
        <Text fontSize={15} fontWeight="bold" color={theme.text} numberOfLines={2} ellipsizeMode="tail">
          {latest.title}
        </Text>
        <Text fontSize={12} color={theme.textMuted}>
          {`Page ${getReadProgress(latest.gid) + 1} / ${latest.pageCount || '?'}`}
        </Text>
        <GlassButton
          label={`Resume P${getReadProgress(latest.gid) + 1}`}
          active
          onTap={() => openDetails(latest)}
          layout={{ alignSelf: 'flex-start', height: 34, paddingVertical: 6 }}
        />
      </View>
    </TapBox>
  ) : store.bookmarks.length === 0 && store.offlineGalleries.length === 0 ? (
    <View
      layout={{ padding: 24, alignItems: 'center', gap: 6 }}
      style={{ background: theme.surface, cornerRadius: 16 }}
    >
      <Text fontSize={15} fontWeight="bold" color={theme.text}>
        No bookmarks or history yet
      </Text>
      <Text fontSize={12.5} color={theme.textMuted}>
        Save galleries, download offline copies, or start reading from Browse.
      </Text>
    </View>
  ) : (
    <View
      layout={{ padding: 20, alignItems: 'center', gap: 6 }}
      style={{ background: theme.surface, cornerRadius: 16 }}
    >
      <Text fontSize={15} fontWeight="bold" color={theme.text}>
        No recent reading history
      </Text>
      <Text fontSize={12.5} color={theme.textMuted}>
        Open a saved bookmark or offline copy to resume reading here.
      </Text>
    </View>
  )

  const renderDownloadsList = () => (
    <View layout={{ gap: 10 }}>
      {downloadGroups.length > 2 ? (
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {downloadGroups.map((grp) => (
            <TapBox
              key={grp}
              onTap={() => setSelectedGroup(grp)}
              layout={{ paddingHorizontal: 10, paddingVertical: 5 }}
              style={{
                cornerRadius: 10,
                background: effectiveGroup === grp ? theme.accent : theme.surfaceAlt,
              }}
            >
              <Text
                fontSize={12}
                fontWeight="semibold"
                color={effectiveGroup === grp ? theme.accentFg : theme.textMuted}
              >
                {grp}
              </Text>
            </TapBox>
          ))}
        </View>
      ) : null}

      {filteredDownloads.length === 0 ? (
        <View
          layout={{ padding: 18, gap: 4, alignItems: 'center' }}
          style={{ background: theme.surface, cornerRadius: 14 }}
        >
          <Text fontSize={13.5} fontWeight="semibold" color={theme.text}>
            No Offline Downloads
          </Text>
          <Text fontSize={12} color={theme.textMuted}>
            Open any gallery and tap H@H / DL → Download Offline to read without internet.
          </Text>
        </View>
      ) : (
        filteredDownloads.map((rec) => {
          const ratio = rec.pageCount > 0 ? Math.min(1, rec.downloadedPages / rec.pageCount) : 0
          const statusLabel =
            rec.status === 'completed'
              ? `Offline Ready · ${rec.downloadedPages}P`
              : rec.status === 'downloading'
                ? `Downloading ${rec.downloadedPages}/${rec.pageCount}P...`
                : rec.status === 'paused'
                  ? `Paused (${rec.downloadedPages}/${rec.pageCount}P)`
                  : rec.status === 'queued'
                    ? 'Queued...'
                    : `Error (${rec.downloadedPages}/${rec.pageCount}P)`

          return (
            <View
              key={rec.gid}
              layout={{ padding: 12, gap: 10 }}
              style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
            >
              <View layout={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <RemoteImage
                  url={rec.localCoverPath ? `local://${rec.localCoverPath}` : rec.coverUrl}
                  layout={{ width: 58, height: 82 }}
                  style={{ cornerRadius: 8 }}
                  resizeMode="cover"
                />
                <View layout={{ flex: 1, gap: 4 }}>
                  <Text fontSize={13.5} fontWeight="semibold" color={theme.text} numberOfLines={2}>
                    {rec.title}
                  </Text>
                  <Text fontSize={11.5} color={theme.textMuted}>
                    {`${rec.group || 'Default'} · ${statusLabel}`}
                  </Text>
                  <View
                    layout={{ height: 5, overflow: 'hidden' }}
                    style={{ cornerRadius: 3, background: theme.surfaceAlt }}
                  >
                    <View
                      layout={{ width: `${Math.round(ratio * 100)}%`, height: 5 }}
                      style={{
                        background:
                          rec.status === 'completed'
                            ? '#34c759'
                            : rec.status === 'error'
                              ? '#ff453a'
                              : theme.accent,
                      }}
                    />
                  </View>
                  {rec.error ? (
                    <Text fontSize={11} color="#ff453a" numberOfLines={2}>
                      {rec.error}
                    </Text>
                  ) : null}
                </View>
              </View>

              <View layout={{ flexDirection: 'row', gap: 8 }}>
                {rec.downloadedPages > 0 ? (
                  <GlassButton
                    label="Read Offline"
                    active
                    onTap={() => openOfflineReader(rec)}
                    layout={{ flex: 1, height: 34 }}
                  />
                ) : null}
                {rec.status === 'downloading' || rec.status === 'queued' ? (
                  <GlassButton
                    label="Pause"
                    onTap={() => pauseOfflineDownload(rec.gid)}
                    layout={{ height: 34 }}
                  />
                ) : rec.status !== 'completed' ? (
                  <GlassButton
                    label="Resume"
                    onTap={() => resumeOfflineDownload(rec.gid)}
                    layout={{ height: 34 }}
                  />
                ) : null}
                <GlassButton
                  label="Delete"
                  onTap={() => deleteOfflineDownload(rec.gid)}
                  layout={{ height: 34 }}
                />
              </View>
            </View>
          )
        })
      )}
    </View>
  )

  const renderGrid = (items: GallerySummary[], containerW: number) => {
    if (items.length === 0) return null
    const cols = 2
    const gap = 10
    const cardW = Math.max(110, Math.floor((containerW - gap) / cols))
    const rows: GallerySummary[][] = []
    for (let i = 0; i < items.length; i += cols) {
      rows.push(items.slice(i, i + cols))
    }
    return (
      <View layout={{ gap: 14 }}>
        {rows.map((row, rIdx) => (
          <View key={rIdx} layout={{ flexDirection: 'row', gap }}>
            {row.map((g) => (
              <GalleryCoverCard
                key={g.gid}
                gallery={g}
                width={cardW}
                progressPage={store.readProgress[String(g.gid)]}
                onPress={() => openDetails(g)}
              />
            ))}
          </View>
        ))}
      </View>
    )
  }

  // Split two-pane Library on unfolded iPhone Duo landscape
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
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
        style={{ background: theme.bg }}
      >
        <View layout={{ width: leftW }}>
          <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
            <View layout={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 16 }}>
              <Text fontSize={16} fontWeight="bold" color={theme.text}>
                Continue Reading
              </Text>
              {continueHero}
              {store.bookmarks.length > 0 ? (
                <View layout={{ gap: 10 }}>
                  <Text fontSize={16} fontWeight="bold" color={theme.text}>
                    {`Saved Bookmarks (${store.bookmarks.length})`}
                  </Text>
                  {renderGrid(store.bookmarks, leftW - 32)}
                </View>
              ) : null}
            </View>
          </AppScrollView>
        </View>

        <View layout={{ width: foldGap }} style={{ background: duo.verticalFold ? '#000000' : theme.border }} />

        <View layout={{ flex: 1 }}>
          <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
            <View layout={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 14 }}>
              {/* Right pane toggle: Offline Downloads | Recent History */}
              <View
                layout={{ flexDirection: 'row', padding: 3, gap: 4 }}
                style={{ background: theme.surfaceAlt, cornerRadius: 12 }}
              >
                <TapBox
                  onTap={() => setRightPaneTab('downloads')}
                  layout={{ flex: 1, paddingVertical: 8, alignItems: 'center' }}
                  style={{
                    cornerRadius: 9,
                    background: rightPaneTab === 'downloads' ? theme.surface : 'transparent',
                  }}
                >
                  <Text
                    fontSize={12.5}
                    fontWeight="semibold"
                    color={rightPaneTab === 'downloads' ? theme.text : theme.textMuted}
                  >
                    {`Offline Downloads (${store.offlineGalleries.length})`}
                  </Text>
                </TapBox>
                <TapBox
                  onTap={() => setRightPaneTab('history')}
                  layout={{ flex: 1, paddingVertical: 8, alignItems: 'center' }}
                  style={{
                    cornerRadius: 9,
                    background: rightPaneTab === 'history' ? theme.surface : 'transparent',
                  }}
                >
                  <Text
                    fontSize={12.5}
                    fontWeight="semibold"
                    color={rightPaneTab === 'history' ? theme.text : theme.textMuted}
                  >
                    {`History (${store.history.length})`}
                  </Text>
                </TapBox>
              </View>

              {rightPaneTab === 'downloads' ? (
                renderDownloadsList()
              ) : restHistory.length > 0 ? (
                renderGrid(restHistory, rightW - 32)
              ) : (
                <Text fontSize={13} color={theme.textMuted}>
                  Recently opened galleries appear here.
                </Text>
              )}
            </View>
          </AppScrollView>
        </View>
      </View>
    )
  }

  // Outer Display / Portrait single-column Bookmarks, Downloads & History
  const contentW = Math.max(280, duo.width - insets.left - insets.right - 28)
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
      <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
        <View layout={{ padding: 14, paddingBottom: insets.bottom + 28, gap: 16 }}>
          <Text fontSize={16} fontWeight="bold" color={theme.text}>
            Continue Reading
          </Text>
          {continueHero}
          <View layout={{ gap: 10 }}>
            <Text fontSize={16} fontWeight="bold" color={theme.text}>
              {`Offline Downloads (${store.offlineGalleries.length})`}
            </Text>
            {renderDownloadsList()}
          </View>
          {store.bookmarks.length > 0 ? (
            <View layout={{ gap: 10 }}>
              <Text fontSize={16} fontWeight="bold" color={theme.text}>
                {`Saved (${store.bookmarks.length})`}
              </Text>
              {renderGrid(store.bookmarks, contentW)}
            </View>
          ) : null}
          {restHistory.length > 0 ? (
            <View layout={{ gap: 10 }}>
              <Text fontSize={16} fontWeight="bold" color={theme.text}>
                Recent History
              </Text>
              {renderGrid(restHistory, contentW)}
            </View>
          ) : null}
        </View>
      </AppScrollView>
    </View>
  )
}
