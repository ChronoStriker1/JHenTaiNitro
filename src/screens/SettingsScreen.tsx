import { Text, TextInput, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { AppScrollView, GlassButton, TapBox, useTheme } from '../components/ui'
import { useDuoMetrics } from '../services/duo'
import { clearImageLoaderCache } from '../services/imageCache'
import { clearHistory, updateSettings, useAppStore } from '../services/store'

function SettingToggleRow({
  title,
  subtitle,
  value,
  onToggle,
}: {
  title: string
  subtitle?: string
  value: boolean
  onToggle: () => void
}) {
  const theme = useTheme()
  return (
    <TapBox
      onTap={onToggle}
      layout={{ padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
      style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
    >
      <View layout={{ flex: 1, gap: 2 }}>
        <Text fontSize={14} fontWeight="semibold" color={theme.text}>
          {title}
        </Text>
        {subtitle ? (
          <Text fontSize={12} color={theme.textMuted}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View
        layout={{ paddingHorizontal: 10, paddingVertical: 4 }}
        style={{ cornerRadius: 12, background: value ? theme.accent : theme.surfaceAlt }}
      >
        <Text fontSize={12} fontWeight="bold" color={value ? theme.accentFg : theme.textMuted}>
          {value ? 'ON' : 'OFF'}
        </Text>
      </View>
    </TapBox>
  )
}

export function SettingsScreen() {
  const theme = useTheme()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const { settings } = useAppStore()

  const foldSummary = duo.verticalFold
    ? `Vertical fold x=${Math.round(duo.verticalFold.left)} w=${Math.round(duo.verticalFold.width)}`
    : duo.horizontalFold
      ? `Horizontal fold y=${Math.round(duo.horizontalFold.top)} h=${Math.round(duo.horizontalFold.height)}`
      : 'Flat (no active division region)'

  return (
    <View
      layout={{ flex: 1, paddingLeft: insets.left, paddingRight: insets.right }}
      style={{ background: theme.bg }}
    >
      <AppScrollView contentInsetAdjustmentBehavior="automatic" layout={{ flex: 1 }}>
        <View layout={{ padding: 16, paddingBottom: insets.bottom + 32, gap: 12 }}>
          <Text fontSize={13} fontWeight="bold" color={theme.textMuted}>
            READER &amp; IPHONE DUO
          </Text>

          <SettingToggleRow
            title="Two-Page Book View in Landscape"
            subtitle="Open landscape uses two-page spread; portrait & outer screen stay single-page"
            value={settings.autoBookModeInLandscape}
            onToggle={() => updateSettings({ autoBookModeInLandscape: !settings.autoBookModeInLandscape })}
          />

          <SettingToggleRow
            title="Right-to-Left (Manga Order)"
            subtitle={settings.readingOrder === 'rtl' ? 'Currently Right → Left' : 'Currently Left → Right'}
            value={settings.readingOrder === 'rtl'}
            onToggle={() => updateSettings({ readingOrder: settings.readingOrder === 'rtl' ? 'ltr' : 'rtl' })}
          />

          <SettingToggleRow
            title="First Page Alone (±1 Shift)"
            subtitle="Keep cover alone so interior two-page spreads align across the fold"
            value={settings.firstPageAlone}
            onToggle={() => updateSettings({ firstPageAlone: !settings.firstPageAlone })}
          />

          <Text fontSize={13} fontWeight="bold" color={theme.textMuted} layout={{ marginTop: 8 }}>
            SITE &amp; COOKIE AUTH (OPTIONAL)
          </Text>

          <SettingToggleRow
            title="Use ExHentai"
            subtitle="Requires valid ipb_member_id, ipb_pass_hash & igneous cookies below"
            value={settings.useExHentai}
            onToggle={() => updateSettings({ useExHentai: !settings.useExHentai })}
          />

          <View
            layout={{ padding: 14, gap: 10 }}
            style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
          >
            <Text fontSize={12} fontWeight="semibold" color={theme.textMuted}>
              ipb_member_id
            </Text>
            <View layout={{ height: 38, paddingHorizontal: 10 }} style={{ background: theme.surfaceAlt, cornerRadius: 10 }}>
              <TextInput
                defaultValue={settings.ipbMemberId}
                placeholder="Optional"
                onTextChanged={(c) => updateSettings({ ipbMemberId: c.text })}
                layout={{ flex: 1, height: 36 }}
              />
            </View>
            <Text fontSize={12} fontWeight="semibold" color={theme.textMuted}>
              ipb_pass_hash
            </Text>
            <View layout={{ height: 38, paddingHorizontal: 10 }} style={{ background: theme.surfaceAlt, cornerRadius: 10 }}>
              <TextInput
                defaultValue={settings.ipbPassHash}
                placeholder="Optional"
                onTextChanged={(c) => updateSettings({ ipbPassHash: c.text })}
                layout={{ flex: 1, height: 36 }}
              />
            </View>
            <Text fontSize={12} fontWeight="semibold" color={theme.textMuted}>
              igneous
            </Text>
            <View layout={{ height: 38, paddingHorizontal: 10 }} style={{ background: theme.surfaceAlt, cornerRadius: 10 }}>
              <TextInput
                defaultValue={settings.igneous}
                placeholder="Optional (ExHentai)"
                onTextChanged={(c) => updateSettings({ igneous: c.text })}
                layout={{ flex: 1, height: 36 }}
              />
            </View>
          </View>

          <Text fontSize={13} fontWeight="bold" color={theme.textMuted} layout={{ marginTop: 8 }}>
            LIVE DUO TELEMETRY (NITROUI + UIKIT)
          </Text>

          <View
            layout={{ padding: 14, gap: 4 }}
            style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
          >
            <Text fontSize={12.5} color={theme.text}>
              {`Window: ${Math.round(duo.width)} × ${Math.round(duo.height)} pt (@${duo.scale}x)`}
            </Text>
            <Text fontSize={12.5} color={theme.text}>
              Pose: {duo.isWideLandscape ? 'Wide Landscape (Book Mode Ready)' : 'Compact / Portrait'}
            </Text>
            <Text fontSize={12.5} color={theme.text}>
              Vertical Duo Bar: {duo.hasVerticalBar ? 'Detected' : 'Standard Horizontal'}
            </Text>
            <Text fontSize={12.5} color={theme.textMuted}>
              Hinge: {foldSummary}
            </Text>
          </View>

          <View layout={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <GlassButton label="Clear Image Cache" onTap={clearImageLoaderCache} layout={{ flex: 1 }} />
            <GlassButton label="Clear History" onTap={clearHistory} layout={{ flex: 1 }} />
          </View>
        </View>
      </AppScrollView>
    </View>
  )
}
