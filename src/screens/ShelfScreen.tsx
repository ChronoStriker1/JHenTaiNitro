import { useNavigation } from 'nitro-ui-navigation'
import { Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { AppScrollView, GalleryCoverCard, GlassButton, RemoteImage, TapBox, useTheme } from '../components/ui'
import { useDuoMetrics } from '../services/duo'
import { getCategoryColor, type GallerySummary } from '../services/ehApi'
import { getReadProgress, useAppStore } from '../services/store'

export function ShelfScreen() {
  const theme = useTheme()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const store = useAppStore()
  const navigation = useNavigation<any>()

  const openDetails = (gallery: GallerySummary) => {
    navigation.navigate('ShelfDetails', { gallery })
  }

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
  ) : (
    <View
      layout={{ padding: 24, alignItems: 'center', gap: 6 }}
      style={{ background: theme.surface, cornerRadius: 16 }}
    >
      <Text fontSize={15} fontWeight="bold" color={theme.text}>
        No bookmarks or history yet
      </Text>
      <Text fontSize={12.5} color={theme.textMuted}>
        Save galleries or start reading from Browse to track progress here.
      </Text>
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

  // Split two-pane Shelf on unfolded iPhone Duo landscape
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
            <View layout={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 12 }}>
              <Text fontSize={16} fontWeight="bold" color={theme.text}>
                {`Recent History (${store.history.length})`}
              </Text>
              {restHistory.length > 0 ? (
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

  // Outer Display / Portrait single-column Bookmarks & History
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
