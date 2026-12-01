import { useState } from 'react'
import { useNavigation } from 'nitro-ui-navigation'
import { Text, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { AppScrollView, GlassButton, TapBox, useTheme } from '../components/ui'
import {
  dismissKeyboard,
  isValidIgneous,
  nativeAuth,
  nativeClipboard,
  useDuoMetrics,
} from '../services/duo'
import type { FeedSource } from '../services/ehApi'
import { clearImageLoaderCache } from '../services/imageCache'
import {
  clearHistory,
  getCookieHeader,
  hasLoggedIn,
  logoutAccount,
  resetPreferences,
  updateSettings,
  useAppStore,
  type BrowseListMode,
  type ThemeMode,
} from '../services/store'

function SectionHeader({ title }: { title: string }) {
  const theme = useTheme()
  return (
    <Text fontSize={12.5} fontWeight="bold" color={theme.textMuted} layout={{ marginTop: 10, marginLeft: 2 }}>
      {title}
    </Text>
  )
}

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

function SettingChoiceRow<T extends string | number>({
  title,
  subtitle,
  value,
  options,
  onSelect,
}: {
  title: string
  subtitle?: string
  value: T
  options: { value: T; label: string }[]
  onSelect: (v: T) => void
}) {
  const theme = useTheme()
  return (
    <View
      layout={{ padding: 14, gap: 10 }}
      style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
    >
      <View layout={{ gap: 2 }}>
        <Text fontSize={14} fontWeight="semibold" color={theme.text}>
          {title}
        </Text>
        {subtitle ? (
          <Text fontSize={12} color={theme.textMuted}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map((opt) => {
          const active = opt.value === value
          return (
            <TapBox
              key={String(opt.value)}
              onTap={() => onSelect(opt.value)}
              layout={{ paddingHorizontal: 11, paddingVertical: 6 }}
              style={{
                cornerRadius: 10,
                background: active ? theme.accent : theme.surfaceAlt,
              }}
            >
              <Text fontSize={12} fontWeight="semibold" color={active ? theme.accentFg : theme.text}>
                {opt.label}
              </Text>
            </TapBox>
          )
        })}
      </View>
    </View>
  )
}

function CookieRow({
  name,
  value,
  onCopy,
  rightAction,
}: {
  name: string
  value: string
  onCopy: () => void
  rightAction?: { label: string; onTap: () => void }
}) {
  const theme = useTheme()
  return (
    <View
      layout={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        paddingVertical: 8,
        paddingHorizontal: 10,
      }}
      style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
    >
      <TapBox onTap={onCopy} layout={{ flex: 1, gap: 2 }}>
        <Text fontSize={12} fontWeight="bold" color={theme.textMuted}>
          {name}
        </Text>
        <Text fontSize={13} color={value ? theme.text : theme.textMuted} numberOfLines={1}>
          {value || '(not set)'}
        </Text>
      </TapBox>
      {rightAction ? (
        <TapBox
          onTap={rightAction.onTap}
          layout={{ paddingHorizontal: 10, paddingVertical: 6 }}
          style={{ cornerRadius: 10, background: theme.accent }}
        >
          <Text fontSize={12} fontWeight="semibold" color={theme.accentFg}>
            {rightAction.label}
          </Text>
        </TapBox>
      ) : null}
    </View>
  )
}

export function SettingsScreen() {
  const theme = useTheme()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const { settings } = useAppStore()
  const loggedIn = hasLoggedIn(settings)
  const hasIgneous = isValidIgneous(settings.igneous)

  const [refreshingIgneous, setRefreshingIgneous] = useState(false)
  const [accountNotice, setAccountNotice] = useState<string | null>(null)
  const [accountError, setAccountError] = useState<string | null>(null)

  const foldSummary = duo.verticalFold
    ? `Vertical fold x=${Math.round(duo.verticalFold.left)} w=${Math.round(duo.verticalFold.width)}`
    : duo.horizontalFold
      ? `Horizontal fold y=${Math.round(duo.horizontalFold.top)} h=${Math.round(duo.horizontalFold.height)}`
      : 'Flat (no active division region)'

  const handleRefreshIgneous = async () => {
    if (refreshingIgneous || !loggedIn) return
    dismissKeyboard()
    setRefreshingIgneous(true)
    setAccountError(null)
    setAccountNotice(null)
    try {
      const res = await nativeAuth.refreshIgneous(settings.ipbMemberId, settings.ipbPassHash)
      if (res.success && res.igneous) {
        updateSettings({ igneous: res.igneous, useExHentai: true })
        setAccountNotice(`Retrieved igneous (${res.igneous}) and enabled ExHentai.`)
      } else {
        setAccountError(res.error ?? 'Failed to retrieve igneous (Sad panda).')
      }
    } catch (e) {
      setAccountError(e instanceof Error ? e.message : String(e))
    } finally {
      setRefreshingIgneous(false)
    }
  }

  const handleCopyAllCookies = () => {
    const header = getCookieHeader()
    if (!header) return
    nativeClipboard.set(header)
    setAccountError(null)
    setAccountNotice('Copied cookies to clipboard.')
  }

  const handleCopySingle = (name: string, value: string) => {
    if (!value) return
    nativeClipboard.set(`${name}=${value}`)
    setAccountError(null)
    setAccountNotice(`Copied ${name} to clipboard.`)
  }

  const handleLogout = () => {
    logoutAccount()
    setAccountError(null)
    setAccountNotice('Signed out and cleared E-Hentai/ExHentai cookies.')
  }

  return (
    <View
      layout={{ flex: 1, paddingLeft: insets.left, paddingRight: insets.right }}
      style={{ background: theme.bg }}
    >
      <AppScrollView contentInsetAdjustmentBehavior="automatic" layout={{ flex: 1 }}>
        <View layout={{ padding: 16, paddingBottom: insets.bottom + 36, gap: 10 }}>
          {/* ===== 1. ACCOUNT & SITE (EH / EX) ===== */}
          <SectionHeader title="ACCOUNT & SITE (EH / EX)" />

          <View
            layout={{ padding: 14, gap: 10 }}
            style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
          >
            <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <View layout={{ flex: 1, gap: 2 }}>
                <Text fontSize={15} fontWeight="bold" color={theme.text}>
                  {loggedIn ? settings.userName || `Member #${settings.ipbMemberId}` : 'Not Signed In'}
                </Text>
                <Text fontSize={12} color={theme.textMuted}>
                  {loggedIn
                    ? hasIgneous
                      ? `Member #${settings.ipbMemberId} · ExHentai igneous active`
                      : `Member #${settings.ipbMemberId} · E-Hentai active (no igneous yet)`
                    : 'Sign in with Web Login, Password, or Cookie Paste & Parse'}
                </Text>
              </View>
              <GlassButton
                label={loggedIn ? 'Switch / Edit' : 'Sign In'}
                active={!loggedIn}
                onTap={() => {
                  setAccountError(null)
                  setAccountNotice(null)
                  navigation.navigate('Login')
                }}
              />
            </View>

            {accountNotice ? (
              <View
                layout={{ padding: 10 }}
                style={{ background: 'rgba(37, 99, 235, 0.14)', cornerRadius: 10 }}
              >
                <Text fontSize={12} color={theme.accent}>
                  {accountNotice}
                </Text>
              </View>
            ) : null}

            {accountError ? (
              <View
                layout={{ padding: 10 }}
                style={{ background: 'rgba(220, 38, 38, 0.14)', cornerRadius: 10 }}
              >
                <Text fontSize={12} color="#dc2626">
                  {accountError}
                </Text>
              </View>
            ) : null}

            {loggedIn ? (
              <View layout={{ gap: 8, marginTop: 2 }}>
                <CookieRow
                  name="ipb_member_id"
                  value={settings.ipbMemberId}
                  onCopy={() => handleCopySingle('ipb_member_id', settings.ipbMemberId)}
                />
                <CookieRow
                  name="ipb_pass_hash"
                  value={settings.ipbPassHash}
                  onCopy={() => handleCopySingle('ipb_pass_hash', settings.ipbPassHash)}
                />
                <CookieRow
                  name="igneous (ExHentai)"
                  value={settings.igneous}
                  onCopy={() => handleCopySingle('igneous', settings.igneous)}
                  rightAction={{
                    label: refreshingIgneous ? 'Fetching...' : 'Refresh Igneous',
                    onTap: handleRefreshIgneous,
                  }}
                />
                {settings.sk ? (
                  <CookieRow
                    name="sk"
                    value={settings.sk}
                    onCopy={() => handleCopySingle('sk', settings.sk)}
                  />
                ) : null}
                <View layout={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                  <GlassButton label="Copy All Cookies" onTap={handleCopyAllCookies} layout={{ flex: 1 }} />
                  <GlassButton label="Sign Out" onTap={handleLogout} layout={{ flex: 1 }} />
                </View>
              </View>
            ) : (
              <View layout={{ flexDirection: 'row', gap: 8 }}>
                <GlassButton
                  label="Web Login"
                  active
                  onTap={() => navigation.navigate('Login', { initialTab: 'web' })}
                  layout={{ flex: 1 }}
                />
                <GlassButton
                  label="Cookie / Password"
                  onTap={() => navigation.navigate('Login', { initialTab: 'cookie' })}
                  layout={{ flex: 1 }}
                />
              </View>
            )}
          </View>

          <SettingToggleRow
            title="Use ExHentai"
            subtitle={
              hasIgneous
                ? 'Active — browsing & reading from exhentai.org'
                : 'Sign in & retrieve an igneous cookie above to browse exhentai.org'
            }
            value={settings.useExHentai}
            onToggle={() => updateSettings({ useExHentai: !settings.useExHentai })}
          />

          <SettingToggleRow
            title="Fallback to E-Hentai on Error"
            subtitle="Automatically retry on e-hentai.org if an ExHentai gallery fails to load"
            value={settings.redirectToEhOnFallback}
            onToggle={() => updateSettings({ redirectToEhOnFallback: !settings.redirectToEhOnFallback })}
          />

          {/* ===== 2. APPEARANCE & STYLE ===== */}
          <SectionHeader title="APPEARANCE & STYLE" />

          <SettingChoiceRow<ThemeMode>
            title="Theme Mode"
            subtitle="Matches iOS Light / Dark mode or forces your preferred theme"
            value={settings.themeMode}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            onSelect={(themeMode) => updateSettings({ themeMode })}
          />

          <SettingChoiceRow<BrowseListMode>
            title="Browse List Style"
            subtitle="Choose between Cover Wall grid, Compact List with tags, or dense Minimal List"
            value={settings.listMode}
            options={[
              { value: 'grid', label: 'Cover Wall (Grid)' },
              { value: 'compactList', label: 'Compact List' },
              { value: 'minimalList', label: 'Minimal List' },
            ]}
            onSelect={(listMode) => updateSettings({ listMode })}
          />

          <SettingChoiceRow<number>
            title="Browse Grid Columns"
            subtitle="Auto uses 2+2 around the fold in landscape and 2 columns on outer / portrait"
            value={settings.gridColumns}
            options={[
              { value: 0, label: 'Auto' },
              { value: 2, label: '2' },
              { value: 3, label: '3' },
              { value: 4, label: '4' },
              { value: 5, label: '5' },
              { value: 6, label: '6' },
            ]}
            onSelect={(gridColumns) => updateSettings({ gridColumns })}
          />

          <SettingChoiceRow<number>
            title="Detail Page Thumbnail Columns"
            subtitle="Columns in the Book Dossier page contact sheet"
            value={settings.detailThumbColumns}
            options={[
              { value: 0, label: 'Auto (3)' },
              { value: 2, label: '2' },
              { value: 3, label: '3' },
              { value: 4, label: '4' },
              { value: 5, label: '5' },
            ]}
            onSelect={(detailThumbColumns) => updateSettings({ detailThumbColumns })}
          />

          {/* ===== 3. READER & IPHONE DUO ===== */}
          <SectionHeader title="READER & IPHONE DUO" />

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

          <SettingToggleRow
            title="Keep Screen Awake While Reading"
            subtitle="Prevents iOS auto-lock while the Reader is open"
            value={settings.keepScreenAwake}
            onToggle={() => updateSettings({ keepScreenAwake: !settings.keepScreenAwake })}
          />

          <SettingToggleRow
            title="Show Page Status Pill"
            subtitle="Displays page number and spread mode badge in the bottom-right corner"
            value={settings.showReaderStatusBar}
            onToggle={() => updateSettings({ showReaderStatusBar: !settings.showReaderStatusBar })}
          />

          <SettingToggleRow
            title="Invert Left / Right Tap Zones"
            subtitle="Reverses tap-to-turn direction for one-handed reading"
            value={settings.invertTapZones}
            onToggle={() => updateSettings({ invertTapZones: !settings.invertTapZones })}
          />

          <SettingChoiceRow<number>
            title="Page Spacing"
            subtitle="Extra padding around pages in the Reader"
            value={settings.readerPageSpacing}
            options={[
              { value: 0, label: 'None (0 pt)' },
              { value: 4, label: '4 pt' },
              { value: 8, label: '8 pt' },
              { value: 12, label: '12 pt' },
            ]}
            onSelect={(readerPageSpacing) => updateSettings({ readerPageSpacing })}
          />

          <SettingChoiceRow<number>
            title="Preload Pages Ahead"
            subtitle="How many upcoming full-res pages to resolve in the background"
            value={settings.preloadPageCount}
            options={[
              { value: 1, label: '1 page' },
              { value: 2, label: '2 pages' },
              { value: 3, label: '3 pages' },
              { value: 5, label: '5 pages' },
            ]}
            onSelect={(preloadPageCount) => updateSettings({ preloadPageCount })}
          />

          <SettingChoiceRow<number>
            title="Reader Image Width"
            subtitle="Scale page viewport width inside each pane"
            value={settings.readerWidthPercent}
            options={[
              { value: 100, label: '100%' },
              { value: 90, label: '90%' },
              { value: 80, label: '80%' },
            ]}
            onSelect={(readerWidthPercent) => updateSettings({ readerWidthPercent })}
          />

          {/* ===== 4. BROWSING & PREFERENCES ===== */}
          <SectionHeader title="BROWSING & PREFERENCES" />

          <SettingChoiceRow<FeedSource>
            title="Default Home Feed"
            subtitle="Initial feed loaded when opening Browse"
            value={settings.defaultFeed}
            options={[
              { value: 'popular', label: 'Popular' },
              { value: 'latest', label: 'Latest' },
              { value: 'watched', label: 'Watched' },
              { value: 'favorites', label: 'Favorites' },
            ]}
            onSelect={(defaultFeed) => updateSettings({ defaultFeed })}
          />

          <SettingToggleRow
            title="Auto-Load Next Page"
            subtitle="Automatically load more galleries as you scroll near the bottom"
            value={settings.autoLoadMore}
            onToggle={() => updateSettings({ autoLoadMore: !settings.autoLoadMore })}
          />

          <SettingToggleRow
            title="Show Japanese Title on Details"
            subtitle="Displays original Japanese subtitle beneath the English title when available"
            value={settings.showJapaneseTitle}
            onToggle={() => updateSettings({ showJapaneseTitle: !settings.showJapaneseTitle })}
          />

          <SettingToggleRow
            title="Show Comments Tab"
            subtitle="Display community comments alongside the page contact sheet"
            value={settings.showComments}
            onToggle={() => updateSettings({ showComments: !settings.showComments })}
          />

          <SettingToggleRow
            title="Load All Comments"
            subtitle="Requests full comment history (hc=1) when opening a gallery"
            value={settings.showAllComments}
            onToggle={() => updateSettings({ showAllComments: !settings.showAllComments })}
          />

          <SettingToggleRow
            title="Show Tags in Compact List"
            subtitle="Displays tag pills directly on rows when using Compact List mode"
            value={settings.showTagsOnList}
            onToggle={() => updateSettings({ showTagsOnList: !settings.showTagsOnList })}
          />

          {/* ===== 5. STORAGE, TELEMETRY & ABOUT ===== */}
          <SectionHeader title="STORAGE, DUO TELEMETRY & ABOUT" />

          <View
            layout={{ padding: 14, gap: 4 }}
            style={{ background: theme.surface, cornerRadius: 14, borderColor: theme.border }}
          >
            <Text fontSize={12.5} color={theme.text}>
              {`JHenTai Nitro v0.2.1 (Build 3) · top.jtmonster.jhentai.nitro`}
            </Text>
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

          <View layout={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
            <GlassButton label="Clear Cache" onTap={clearImageLoaderCache} layout={{ flex: 1 }} />
            <GlassButton label="Clear History" onTap={clearHistory} layout={{ flex: 1 }} />
            <GlassButton
              label="Reset Prefs"
              onTap={() => {
                resetPreferences()
                setAccountNotice('Reset preferences to defaults (kept your account cookies).')
              }}
              layout={{ flex: 1 }}
            />
          </View>
        </View>
      </AppScrollView>
    </View>
  )
}
