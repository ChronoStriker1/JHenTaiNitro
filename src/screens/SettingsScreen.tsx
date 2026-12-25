import { Fragment, useRef, useState, type ReactNode } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import { Text, TextInput, useSafeAreaInsets, View, type TextInputRef } from 'nitro-ui-renderer'
import { AppScrollView, TapBox, useTheme } from '../components/ui'
import {
  authenticateUser,
  dismissKeyboard,
  isValidIgneous,
  nativeAuth,
  nativeClipboard,
  nativeOfflineFiles,
  useDuoMetrics,
} from '../services/duo'
import { cancelAllOfflineDownloads } from '../services/downloadManager'
import { fetchMyTags, type FeedSource } from '../services/ehApi'
import { clearImageLoaderCache } from '../services/imageCache'
import {
  addBlockRule,
  clearAllOfflineGalleries,
  clearHistory,
  getCookieHeader,
  hasLoggedIn,
  logoutAccount,
  removeBlockRule,
  resetPreferences,
  setMyTags,
  toggleBlockRule,
  updateSettings,
  useAppStore,
  type BlockRuleTarget,
  type BrowseListMode,
  type ReaderMode,
  type TapZonePreset,
  type ThemeMode,
} from '../services/store'

export type SettingsCategoryId =
  | 'account'
  | 'appearance'
  | 'reader'
  | 'browsing'
  | 'downloads'
  | 'tagsBlocks'
  | 'security'
  | 'storage'

interface ApplePalette {
  bg: string
  card: string
  separator: string
  text: string
  secondary: string
  chevron: string
  blue: string
  green: string
  red: string
  switchOff: string
  segmentBg: string
  segmentActive: string
  selectedRowBg: string
}

function useApplePalette(): ApplePalette {
  const { dark } = useTheme()
  return dark
    ? {
        bg: '#000000',
        card: '#1c1c1e',
        separator: '#38383a',
        text: '#ffffff',
        secondary: '#8e8e93',
        chevron: '#636366',
        blue: '#0a84ff',
        green: '#30d158',
        red: '#ff453a',
        switchOff: '#39393d',
        segmentBg: '#2c2c2e',
        segmentActive: '#636366',
        selectedRowBg: '#0a84ff',
      }
    : {
        bg: '#f2f2f7',
        card: '#ffffff',
        separator: '#e5e5ea',
        text: '#000000',
        secondary: '#6d6d72',
        chevron: '#c7c7cc',
        blue: '#007aff',
        green: '#34c759',
        red: '#ff3b30',
        switchOff: '#e9e9eb',
        segmentBg: '#e5e5ea',
        segmentActive: '#ffffff',
        selectedRowBg: '#007aff',
      }
}

function AppleSwitch({ value, onToggle }: { value: boolean; onToggle: () => void }) {
  const p = useApplePalette()
  return (
    <TapBox
      onTap={onToggle}
      layout={{
        width: 51,
        height: 31,
        padding: 2,
        justifyContent: 'center',
        alignItems: value ? 'flex-end' : 'flex-start',
      }}
      style={{
        cornerRadius: 16,
        background: value ? p.green : p.switchOff,
      }}
    >
      <View
        layout={{ width: 27, height: 27 }}
        style={{ cornerRadius: 14, background: '#ffffff' }}
      />
    </TapBox>
  )
}

function IconBadge({ glyph, bg }: { glyph: string; bg: string }) {
  return (
    <View
      layout={{
        width: 28,
        height: 28,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      style={{ cornerRadius: 7, background: bg }}
    >
      <Text fontSize={13} fontWeight="bold" color="#ffffff">
        {glyph}
      </Text>
    </View>
  )
}

function InsetGroup({
  header,
  footer,
  rows,
}: {
  header?: string
  footer?: string
  rows: Array<ReactNode | null | undefined | false>
}) {
  const p = useApplePalette()
  const visible = rows.filter(Boolean) as ReactNode[]
  if (visible.length === 0) return null

  return (
    <View layout={{ gap: 6 }}>
      {header ? (
        <Text
          fontSize={12}
          fontWeight="regular"
          color={p.secondary}
          layout={{ marginLeft: 16, marginTop: 4 }}
        >
          {header.toUpperCase()}
        </Text>
      ) : null}
      <View
        layout={{ overflow: 'hidden' }}
        style={{ background: p.card, cornerRadius: 14 }}
      >
        {visible.map((row, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? (
              <View
                layout={{ height: 1, marginLeft: 16 }}
                style={{ background: p.separator }}
              />
            ) : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? (
        <Text
          fontSize={12}
          lineHeight={16}
          color={p.secondary}
          layout={{ marginHorizontal: 16, marginTop: 1 }}
        >
          {footer}
        </Text>
      ) : null}
    </View>
  )
}

function ToggleRow({
  title,
  value,
  onToggle,
}: {
  title: string
  value: boolean
  onToggle: () => void
}) {
  const p = useApplePalette()
  return (
    <TapBox
      onTap={onToggle}
      layout={{
        minHeight: 46,
        paddingHorizontal: 16,
        paddingVertical: 8,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <Text fontSize={15} color={p.text} layout={{ flex: 1 }}>
        {title}
      </Text>
      <AppleSwitch value={value} onToggle={onToggle} />
    </TapBox>
  )
}

function CheckRow({
  title,
  selected,
  onTap,
}: {
  title: string
  selected: boolean
  onTap: () => void
}) {
  const p = useApplePalette()
  return (
    <TapBox
      onTap={onTap}
      layout={{
        minHeight: 44,
        paddingHorizontal: 16,
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <Text fontSize={15} color={p.text} layout={{ flex: 1 }}>
        {title}
      </Text>
      {selected ? (
        <Text fontSize={16} fontWeight="bold" color={p.blue}>
          ✓
        </Text>
      ) : null}
    </TapBox>
  )
}

function SegmentedRow<T extends string | number>({
  title,
  value,
  options,
  onSelect,
}: {
  title?: string
  value: T
  options: { value: T; label: string }[]
  onSelect: (v: T) => void
}) {
  const p = useApplePalette()
  return (
    <View layout={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}>
      {title ? (
        <Text fontSize={15} color={p.text}>
          {title}
        </Text>
      ) : null}
      <View
        layout={{ flexDirection: 'row', padding: 2, gap: 2 }}
        style={{ background: p.segmentBg, cornerRadius: 9 }}
      >
        {options.map((opt) => {
          const active = opt.value === value
          return (
            <TapBox
              key={String(opt.value)}
              onTap={() => onSelect(opt.value)}
              layout={{ flex: 1, paddingVertical: 6, alignItems: 'center' }}
              style={{
                cornerRadius: 7,
                background: active ? p.segmentActive : 'transparent',
              }}
            >
              <Text
                fontSize={13}
                fontWeight={active ? 'semibold' : 'regular'}
                color={p.text}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </TapBox>
          )
        })}
      </View>
    </View>
  )
}

function InfoRow({
  title,
  value,
  onTap,
  chevron,
}: {
  title: string
  value?: string
  onTap?: () => void
  chevron?: boolean
}) {
  const p = useApplePalette()
  const content = (
    <View
      layout={{
        minHeight: 44,
        paddingHorizontal: 16,
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <Text fontSize={15} color={p.text}>
        {title}
      </Text>
      <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
        {value ? (
          <Text fontSize={14} color={p.secondary} numberOfLines={1} ellipsizeMode="tail">
            {value}
          </Text>
        ) : null}
        {chevron ? (
          <Text fontSize={16} fontWeight="semibold" color={p.chevron}>
            ›
          </Text>
        ) : null}
      </View>
    </View>
  )
  return onTap ? <TapBox onTap={onTap}>{content}</TapBox> : content
}

function ActionRow({
  title,
  destructive,
  disabled,
  onTap,
}: {
  title: string
  destructive?: boolean
  disabled?: boolean
  onTap: () => void
}) {
  const p = useApplePalette()
  return (
    <TapBox
      onTap={() => {
        if (!disabled) onTap()
      }}
      layout={{
        minHeight: 44,
        paddingHorizontal: 16,
        paddingVertical: 11,
        justifyContent: 'center',
      }}
    >
      <Text
        fontSize={15}
        fontWeight="regular"
        color={disabled ? p.secondary : destructive ? p.red : p.blue}
      >
        {title}
      </Text>
    </TapBox>
  )
}

function SidebarCategoryRow({
  glyph,
  badgeBg,
  title,
  detail,
  selected,
  showChevron,
  onTap,
}: {
  glyph: string
  badgeBg: string
  title: string
  detail?: string
  selected?: boolean
  showChevron?: boolean
  onTap: () => void
}) {
  const p = useApplePalette()
  return (
    <TapBox
      onTap={onTap}
      layout={{
        minHeight: 46,
        paddingHorizontal: 14,
        paddingVertical: 9,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      }}
      style={{
        background: selected ? p.selectedRowBg : 'transparent',
      }}
    >
      <IconBadge glyph={glyph} bg={selected ? 'rgba(255,255,255,0.22)' : badgeBg} />
      <Text
        fontSize={15}
        fontWeight={selected ? 'semibold' : 'regular'}
        color={selected ? '#ffffff' : p.text}
        layout={{ flex: 1 }}
        numberOfLines={1}
      >
        {title}
      </Text>
      {detail ? (
        <Text
          fontSize={13.5}
          color={selected ? 'rgba(255,255,255,0.85)' : p.secondary}
          numberOfLines={1}
        >
          {detail}
        </Text>
      ) : null}
      {showChevron ? (
        <Text fontSize={16} fontWeight="semibold" color={p.chevron}>
          ›
        </Text>
      ) : null}
    </TapBox>
  )
}

const CATEGORY_TITLES: Record<SettingsCategoryId, string> = {
  account: 'Account & Site',
  appearance: 'Appearance',
  reader: 'Reader & iPhone Duo',
  browsing: 'Browsing & Comments',
  downloads: 'Downloads & H@H',
  tagsBlocks: 'My Tags & Block Rules',
  security: 'Security & Network',
  storage: 'Storage & About',
}

function SettingsCategoryContent({ category }: { category: SettingsCategoryId }) {
  const p = useApplePalette()
  const duo = useDuoMetrics()
  const navigation = useNavigation<any>()
  const store = useAppStore()
  const { settings } = store
  const loggedIn = hasLoggedIn(settings)
  const hasIgneous = isValidIgneous(settings.igneous)

  const [refreshingIgneous, setRefreshingIgneous] = useState(false)
  const [syncingMyTags, setSyncingMyTags] = useState(false)
  const [blockPattern, setBlockPattern] = useState('')
  const [blockTarget, setBlockTarget] = useState<BlockRuleTarget>('tag')
  const [blockRegex, setBlockRegex] = useState(false)
  const [domainDraft, setDomainDraft] = useState(settings.customDomain)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const blockInputRef = useRef<TextInputRef | null>(null)

  const handleRefreshIgneous = async () => {
    if (refreshingIgneous || !loggedIn) return
    dismissKeyboard()
    setRefreshingIgneous(true)
    setError(null)
    setNotice(null)
    try {
      const res = await nativeAuth.refreshIgneous(settings.ipbMemberId, settings.ipbPassHash)
      if (res.success && res.igneous) {
        updateSettings({ igneous: res.igneous, useExHentai: true })
        setNotice(`Retrieved igneous (${res.igneous}) and enabled ExHentai.`)
      } else {
        setError(res.error ?? 'Failed to retrieve igneous (Sad panda).')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setRefreshingIgneous(false)
    }
  }

  const copySingle = (name: string, val: string) => {
    if (!val) return
    nativeClipboard.set(`${name}=${val}`)
    setError(null)
    setNotice(`Copied ${name} to clipboard.`)
  }

  const copyAll = () => {
    const header = getCookieHeader()
    if (!header) return
    nativeClipboard.set(header)
    setError(null)
    setNotice('Copied all cookies to clipboard.')
  }

  const banner = (
    <>
      {notice ? (
        <View
          layout={{ paddingHorizontal: 14, paddingVertical: 10 }}
          style={{ background: 'rgba(10, 132, 255, 0.14)', cornerRadius: 12 }}
        >
          <Text fontSize={13} color={p.blue}>
            {notice}
          </Text>
        </View>
      ) : null}
      {error ? (
        <View
          layout={{ paddingHorizontal: 14, paddingVertical: 10 }}
          style={{ background: 'rgba(255, 59, 48, 0.14)', cornerRadius: 12 }}
        >
          <Text fontSize={13} color={p.red}>
            {error}
          </Text>
        </View>
      ) : null}
    </>
  )

  if (category === 'account') {
    return (
      <View layout={{ gap: 20 }}>
        {banner}

        <InsetGroup
          header="E-Hentai Account"
          footer={
            loggedIn
              ? `Signed in as ${settings.userName || `Member #${settings.ipbMemberId}`}. Tap any cookie below to copy it.`
              : 'Use Web Login (recommended with Password Manager AutoFill), Password Login, or Cookie Paste & Parse.'
          }
          rows={
            loggedIn
              ? [
                  <InfoRow title="Member" value={settings.userName || `#${settings.ipbMemberId}`} />,
                  <ActionRow
                    title="Switch Account or Edit Cookies"
                    onTap={() => navigation.navigate('Login', { initialTab: 'cookie' })}
                  />,
                ]
              : [
                  <ActionRow
                    title="Sign In via Web Login"
                    onTap={() => navigation.navigate('Login', { initialTab: 'web' })}
                  />,
                  <ActionRow
                    title="Sign In with Cookie or Password"
                    onTap={() => navigation.navigate('Login', { initialTab: 'cookie' })}
                  />,
                ]
          }
        />

        <InsetGroup
          header="Site"
          footer={
            hasIgneous
              ? 'ExHentai igneous cookie is active. Enable Fallback to retry on E-Hentai if a gallery is unavailable.'
              : 'Sign in and refresh your igneous cookie below to enable ExHentai.'
          }
          rows={[
            <ToggleRow
              title="Use ExHentai"
              value={settings.useExHentai}
              onToggle={() => updateSettings({ useExHentai: !settings.useExHentai })}
            />,
            <ToggleRow
              title="Fallback to E-Hentai on Error"
              value={settings.redirectToEhOnFallback}
              onToggle={() => updateSettings({ redirectToEhOnFallback: !settings.redirectToEhOnFallback })}
            />,
          ]}
        />

        {loggedIn ? (
          <>
            <InsetGroup
              header="Stored Cookies"
              rows={[
                <InfoRow
                  title="ipb_member_id"
                  value={settings.ipbMemberId}
                  onTap={() => copySingle('ipb_member_id', settings.ipbMemberId)}
                />,
                <InfoRow
                  title="ipb_pass_hash"
                  value={settings.ipbPassHash}
                  onTap={() => copySingle('ipb_pass_hash', settings.ipbPassHash)}
                />,
                <InfoRow
                  title="igneous"
                  value={settings.igneous || 'Not set'}
                  onTap={() => copySingle('igneous', settings.igneous)}
                />,
                settings.sk ? (
                  <InfoRow
                    title="sk"
                    value={settings.sk}
                    onTap={() => copySingle('sk', settings.sk)}
                  />
                ) : null,
              ]}
            />

            <InsetGroup
              rows={[
                <ActionRow
                  title={refreshingIgneous ? 'Refreshing Igneous...' : 'Refresh Igneous Cookie'}
                  onTap={handleRefreshIgneous}
                />,
                <ActionRow title="Copy All Cookies" onTap={copyAll} />,
              ]}
            />

            <InsetGroup
              rows={[
                <ActionRow
                  title="Sign Out"
                  destructive
                  onTap={() => {
                    logoutAccount()
                    setError(null)
                    setNotice('Signed out and cleared E-Hentai/ExHentai cookies.')
                  }}
                />,
              ]}
            />
          </>
        ) : null}
      </View>
    )
  }

  if (category === 'appearance') {
    return (
      <View layout={{ gap: 20 }}>
        <InsetGroup
          header="Theme"
          footer="System automatically follows your iPhone Duo Light and Dark appearance."
          rows={[
            <SegmentedRow<ThemeMode>
              value={settings.themeMode}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              onSelect={(themeMode) => updateSettings({ themeMode })}
            />,
          ]}
        />

        <InsetGroup
          header="Browse Layout"
          rows={[
            <CheckRow
              title="Cover Wall (Grid)"
              selected={settings.listMode === 'grid'}
              onTap={() => updateSettings({ listMode: 'grid' })}
            />,
            <CheckRow
              title="Compact List with Tags"
              selected={settings.listMode === 'compactList'}
              onTap={() => updateSettings({ listMode: 'compactList' })}
            />,
            <CheckRow
              title="Minimal List"
              selected={settings.listMode === 'minimalList'}
              onTap={() => updateSettings({ listMode: 'minimalList' })}
            />,
          ]}
        />

        <InsetGroup
          header="Grid Columns"
          footer="Auto splits into 2+2 columns around the hinge when unfolded and 2 columns on the outer display."
          rows={[
            <SegmentedRow<number>
              title="Browse Wall"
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
            />,
            <SegmentedRow<number>
              title="Detail Contact Sheet"
              value={settings.detailThumbColumns}
              options={[
                { value: 0, label: 'Auto' },
                { value: 2, label: '2' },
                { value: 3, label: '3' },
                { value: 4, label: '4' },
                { value: 5, label: '5' },
              ]}
              onSelect={(detailThumbColumns) => updateSettings({ detailThumbColumns })}
            />,
          ]}
        />
      </View>
    )
  }

  if (category === 'reader') {
    return (
      <View layout={{ gap: 20 }}>
        <InsetGroup
          header="iPhone Duo Book Mode"
          footer="Unfolded landscape automatically shows two-page spreads split cleanly around the hinge; portrait and outer display stay single-page."
          rows={[
            <ToggleRow
              title="Two-Page Book View in Landscape"
              value={settings.autoBookModeInLandscape}
              onToggle={() => updateSettings({ autoBookModeInLandscape: !settings.autoBookModeInLandscape })}
            />,
            <ToggleRow
              title="First Page Alone (±1 Shift)"
              value={settings.firstPageAlone}
              onToggle={() => updateSettings({ firstPageAlone: !settings.firstPageAlone })}
            />,
            <SegmentedRow<'rtl' | 'ltr'>
              title="Reading Direction"
              value={settings.readingOrder}
              options={[
                { value: 'rtl', label: 'Right → Left (Manga)' },
                { value: 'ltr', label: 'Left → Right' },
              ]}
              onSelect={(readingOrder) => updateSettings({ readingOrder })}
            />,
          ]}
        />

        <InsetGroup
          header="Controls & Display"
          rows={[
            <ToggleRow
              title="Keep Screen Awake"
              value={settings.keepScreenAwake}
              onToggle={() => updateSettings({ keepScreenAwake: !settings.keepScreenAwake })}
            />,
            <ToggleRow
              title="Show Page Status Pill"
              value={settings.showReaderStatusBar}
              onToggle={() => updateSettings({ showReaderStatusBar: !settings.showReaderStatusBar })}
            />,
            <ToggleRow
              title="Invert Left / Right Tap Zones"
              value={settings.invertTapZones}
              onToggle={() => updateSettings({ invertTapZones: !settings.invertTapZones })}
            />,
          ]}
        />

        <InsetGroup
          header="Sizing & Performance"
          rows={[
            <SegmentedRow<ReaderMode>
              title="Reader Mode"
              value={settings.readerMode}
              options={[
                { value: 'paged', label: 'Paged / Book' },
                { value: 'webtoon', label: 'Webtoon Scroll' },
              ]}
              onSelect={(readerMode) => updateSettings({ readerMode })}
            />,
            <SegmentedRow<number>
              title="Auto-Page Turn"
              value={settings.autoPageTurnSeconds}
              options={[
                { value: 0, label: 'Off' },
                { value: 3, label: '3s' },
                { value: 5, label: '5s' },
                { value: 8, label: '8s' },
                { value: 12, label: '12s' },
              ]}
              onSelect={(autoPageTurnSeconds) => updateSettings({ autoPageTurnSeconds })}
            />,
            <SegmentedRow<TapZonePreset>
              title="Tap Zone Layout"
              value={settings.tapZonePreset}
              options={[
                { value: 'standard', label: 'Std' },
                { value: 'inverted', label: 'Invert' },
                { value: 'leftHanded', label: 'Left' },
                { value: 'rightHanded', label: 'Right' },
                { value: 'edgesOnly', label: 'Edges' },
              ]}
              onSelect={(tapZonePreset) =>
                updateSettings({ tapZonePreset, invertTapZones: tapZonePreset === 'inverted' })
              }
            />,
            <SegmentedRow<number>
              title="Page Spacing"
              value={settings.readerPageSpacing}
              options={[
                { value: 0, label: '0 pt' },
                { value: 4, label: '4 pt' },
                { value: 8, label: '8 pt' },
                { value: 12, label: '12 pt' },
              ]}
              onSelect={(readerPageSpacing) => updateSettings({ readerPageSpacing })}
            />,
            <SegmentedRow<number>
              title="Image Width"
              value={settings.readerWidthPercent}
              options={[
                { value: 100, label: '100%' },
                { value: 90, label: '90%' },
                { value: 80, label: '80%' },
              ]}
              onSelect={(readerWidthPercent) => updateSettings({ readerWidthPercent })}
            />,
            <SegmentedRow<number>
              title="Preload Pages Ahead"
              value={settings.preloadPageCount}
              options={[
                { value: 1, label: '1' },
                { value: 2, label: '2' },
                { value: 3, label: '3' },
                { value: 5, label: '5' },
              ]}
              onSelect={(preloadPageCount) => updateSettings({ preloadPageCount })}
            />,
          ]}
        />
      </View>
    )
  }

  if (category === 'browsing') {
    return (
      <View layout={{ gap: 20 }}>
        <InsetGroup
          header="Default Feed"
          footer="Watched and Favorites require signing in to E-Hentai or ExHentai."
          rows={[
            <CheckRow
              title="Popular"
              selected={settings.defaultFeed === 'popular'}
              onTap={() => updateSettings({ defaultFeed: 'popular' })}
            />,
            <CheckRow
              title="Latest"
              selected={settings.defaultFeed === 'latest'}
              onTap={() => updateSettings({ defaultFeed: 'latest' })}
            />,
            <CheckRow
              title="Ranklist (Toplist)"
              selected={settings.defaultFeed === 'ranklist'}
              onTap={() => updateSettings({ defaultFeed: 'ranklist' })}
            />,
            <CheckRow
              title="Watched"
              selected={settings.defaultFeed === 'watched'}
              onTap={() => updateSettings({ defaultFeed: 'watched' })}
            />,
            <CheckRow
              title="Favorites"
              selected={settings.defaultFeed === 'favorites'}
              onTap={() => updateSettings({ defaultFeed: 'favorites' })}
            />,
          ]}
        />

        <InsetGroup
          header="Feed & Details"
          rows={[
            <ToggleRow
              title="Auto-Load Next Page"
              value={settings.autoLoadMore}
              onToggle={() => updateSettings({ autoLoadMore: !settings.autoLoadMore })}
            />,
            <ToggleRow
              title="Show Tags in Compact List"
              value={settings.showTagsOnList}
              onToggle={() => updateSettings({ showTagsOnList: !settings.showTagsOnList })}
            />,
            <ToggleRow
              title="Show Japanese Subtitle"
              value={settings.showJapaneseTitle}
              onToggle={() => updateSettings({ showJapaneseTitle: !settings.showJapaneseTitle })}
            />,
            <ToggleRow
              title="Show Comments Tab"
              value={settings.showComments}
              onToggle={() => updateSettings({ showComments: !settings.showComments })}
            />,
            <ToggleRow
              title="Load All Comments (hc=1)"
              value={settings.showAllComments}
              onToggle={() => updateSettings({ showAllComments: !settings.showAllComments })}
            />,
          ]}
        />
      </View>
    )
  }

  if (category === 'downloads') {
    return (
      <View layout={{ gap: 20 }}>
        {banner}

        <InsetGroup
          header="Hentai@Home (H@H) Defaults"
          footer="Preferred resolution is highlighted with ★ when you tap H@H / DL on any gallery's details page."
          rows={[
            <CheckRow
              title="Original Resolution"
              selected={settings.preferredHHResolution === 'org'}
              onTap={() => updateSettings({ preferredHHResolution: 'org' })}
            />,
            <CheckRow
              title="2400x Resampled"
              selected={settings.preferredHHResolution === '2400'}
              onTap={() => updateSettings({ preferredHHResolution: '2400' })}
            />,
            <CheckRow
              title="1600x Resampled"
              selected={settings.preferredHHResolution === '1600'}
              onTap={() => updateSettings({ preferredHHResolution: '1600' })}
            />,
            <CheckRow
              title="1280x Resampled"
              selected={settings.preferredHHResolution === '1280'}
              onTap={() => updateSettings({ preferredHHResolution: '1280' })}
            />,
            <CheckRow
              title="980x Resampled"
              selected={settings.preferredHHResolution === '980'}
              onTap={() => updateSettings({ preferredHHResolution: '980' })}
            />,
            <CheckRow
              title="780x Resampled"
              selected={settings.preferredHHResolution === '780'}
              onTap={() => updateSettings({ preferredHHResolution: '780' })}
            />,
          ]}
        />

        <InsetGroup
          header="Direct Archive Downloads"
          footer="When enabled, unlocking a Direct Archive on a title immediately hands the .zip download to iOS Safari / Files."
          rows={[
            <SegmentedRow<'original' | 'resample'>
              title="Preferred Archive Quality"
              value={settings.preferredArchiveQuality}
              options={[
                { value: 'original', label: 'Original' },
                { value: 'resample', label: 'Resample' },
              ]}
              onSelect={(preferredArchiveQuality) => updateSettings({ preferredArchiveQuality })}
            />,
            <ToggleRow
              title="Download Original Images by Default"
              value={settings.downloadOriginalByDefault}
              onToggle={() =>
                updateSettings({ downloadOriginalByDefault: !settings.downloadOriginalByDefault })
              }
            />,
            <ToggleRow
              title="Open Unlocked Archive in Safari"
              value={settings.openUnlockedArchiveInSafari}
              onToggle={() =>
                updateSettings({ openUnlockedArchiveInSafari: !settings.openUnlockedArchiveInSafari })
              }
            />,
          ]}
        />

        <InsetGroup
          header="In-App Offline Storage"
          footer="Offline galleries are saved to local app storage and readable without internet in Bookmarks → Offline Downloads."
          rows={[
            <InfoRow
              title="Downloaded Galleries"
              value={`${store.offlineGalleries.length} (${(nativeOfflineFiles.totalSizeBytes() / (1024 * 1024)).toFixed(1)} MB)`}
            />,
            <ActionRow
              title="Delete All Offline Downloads"
              destructive
              onTap={() => {
                cancelAllOfflineDownloads()
                clearAllOfflineGalleries()
                setNotice('Deleted all offline gallery downloads.')
              }}
            />,
          ]}
        />
      </View>
    )
  }

  if (category === 'tagsBlocks') {
    const watchedTags = store.myTags.filter((t) => t.watched)
    const hiddenTags = store.myTags.filter((t) => t.hidden)
    return (
      <View layout={{ gap: 20 }}>
        {banner}

        <InsetGroup
          header="E-Hentai My Tags / Tag Sets"
          footer="Syncing My Tags highlights your watched tags in color on Browse cards & Details and adds them to search autocomplete."
          rows={[
            <InfoRow
              title="Synced My Tags"
              value={`${watchedTags.length} watched · ${hiddenTags.length} hidden`}
            />,
            <ActionRow
              title={syncingMyTags ? 'Syncing My Tags...' : 'Sync My Tags from E-Hentai'}
              disabled={!loggedIn || syncingMyTags}
              onTap={async () => {
                if (!loggedIn || syncingMyTags) return
                setSyncingMyTags(true)
                setError(null)
                setNotice(null)
                try {
                  const list = await fetchMyTags(settings.useExHentai, getCookieHeader())
                  setMyTags(list)
                  setNotice(`Synced ${list.length} tags from E-Hentai My Tags.`)
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e))
                } finally {
                  setSyncingMyTags(false)
                }
              }}
            />,
            ...watchedTags.slice(0, 15).map((t) => (
              <InfoRow key={t.tag} title={t.tag} value={`Weight ${t.weight}`} />
            )),
          ]}
        />

        <InsetGroup
          header="Add Local Block Rule"
          footer="Local block rules hide matching galleries in Browse on-device without consuming E-Hentai's account tag limit."
          rows={[
            <SegmentedRow<BlockRuleTarget>
              title="Match Field"
              value={blockTarget}
              options={[
                { value: 'tag', label: 'Tag' },
                { value: 'title', label: 'Title' },
                { value: 'uploader', label: 'Uploader' },
                { value: 'any', label: 'Any' },
              ]}
              onSelect={setBlockTarget}
            />,
            <ToggleRow
              title="Regular Expression (Regex)"
              value={blockRegex}
              onToggle={() => setBlockRegex((v) => !v)}
            />,
            <View layout={{ paddingHorizontal: 16, paddingVertical: 10, gap: 10 }}>
              <View
                layout={{ height: 38, paddingHorizontal: 10, justifyContent: 'center' }}
                style={{ background: p.segmentBg, cornerRadius: 9 }}
              >
                <TextInput
                  ref={blockInputRef as any}
                  defaultValue={blockPattern}
                  placeholder="e.g. ai generated or female:guro"
                  onTextChanged={(c) => setBlockPattern(c.text)}
                  layout={{ flex: 1, height: 34 }}
                />
              </View>
            </View>,
            <ActionRow
              title="Add Block Rule"
              onTap={() => {
                dismissKeyboard()
                if (!blockPattern.trim()) {
                  setError('Enter a tag, title keyword, uploader, or regex pattern first.')
                  return
                }
                addBlockRule({
                  target: blockTarget,
                  pattern: blockPattern.trim(),
                  isRegex: blockRegex,
                  enabled: true,
                })
                setBlockPattern('')
                blockInputRef.current?.setText('')
                setError(null)
                setNotice('Added local block rule.')
              }}
            />,
          ]}
        />

        <InsetGroup
          header={`Active Block Rules (${store.blockRules.length})`}
          rows={
            store.blockRules.length === 0
              ? [<InfoRow title="No local block rules configured" />]
              : store.blockRules.map((rule) => (
                  <View
                    key={rule.id}
                    layout={{
                      minHeight: 46,
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <TapBox onTap={() => toggleBlockRule(rule.id)} layout={{ flex: 1, gap: 2 }}>
                      <Text fontSize={14.5} color={rule.enabled ? p.text : p.secondary} numberOfLines={1}>
                        {rule.pattern}
                      </Text>
                      <Text fontSize={11.5} color={p.secondary}>
                        {`${rule.target.toUpperCase()}${rule.isRegex ? ' · Regex' : ''}${rule.enabled ? '' : ' · Disabled'}`}
                      </Text>
                    </TapBox>
                    <TapBox
                      onTap={() => removeBlockRule(rule.id)}
                      layout={{ paddingHorizontal: 8, paddingVertical: 4 }}
                    >
                      <Text fontSize={13} color={p.red}>
                        Delete
                      </Text>
                    </TapBox>
                  </View>
                ))
          }
        />
      </View>
    )
  }

  if (category === 'security') {
    return (
      <View layout={{ gap: 20 }}>
        {banner}

        <InsetGroup
          header="Security & Privacy"
          footer="Face ID / Passcode Lock protects the app on launch. Privacy Blur masks the screen in the iOS App Switcher."
          rows={[
            <ToggleRow
              title="Face ID / Passcode App Lock"
              value={settings.appLockEnabled}
              onToggle={async () => {
                if (!settings.appLockEnabled) {
                  const ok = await authenticateUser('Enable Face ID / Passcode Lock for JHenTai Nitro')
                  if (ok) {
                    updateSettings({ appLockEnabled: true })
                    setNotice('App Lock enabled.')
                  } else {
                    setError('Authentication cancelled.')
                  }
                } else {
                  updateSettings({ appLockEnabled: false })
                  setNotice('App Lock disabled.')
                }
              }}
            />,
            <ToggleRow
              title="App Switcher Privacy Blur"
              value={settings.privacyBlurEnabled}
              onToggle={() => updateSettings({ privacyBlurEnabled: !settings.privacyBlurEnabled })}
            />,
          ]}
        />

        <InsetGroup
          header="Network & Custom Proxy / Mirror"
          footer="Leave Custom Host empty to connect directly to e-hentai.org / exhentai.org. Use an https:// reverse proxy origin if your network blocks direct access."
          rows={[
            <View layout={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}>
              <Text fontSize={14} color={p.text}>
                Custom Proxy / Mirror Origin
              </Text>
              <View
                layout={{ height: 38, paddingHorizontal: 10, justifyContent: 'center' }}
                style={{ background: p.segmentBg, cornerRadius: 9 }}
              >
                <TextInput
                  defaultValue={domainDraft}
                  placeholder="https://... (leave empty for default)"
                  onTextChanged={(c) => setDomainDraft(c.text)}
                  layout={{ flex: 1, height: 34 }}
                />
              </View>
            </View>,
            <ActionRow
              title="Save Custom Host"
              onTap={() => {
                dismissKeyboard()
                const cleaned = domainDraft.trim()
                if (cleaned && !/^https?:\/\//i.test(cleaned)) {
                  setError('Custom host must start with https:// or http:// (or leave blank).')
                  return
                }
                updateSettings({ customDomain: cleaned })
                setError(null)
                setNotice(cleaned ? `Using custom origin: ${cleaned}` : 'Restored default E-Hentai / ExHentai host.')
              }}
            />,
            <SegmentedRow<number>
              title="Image Load Retries"
              value={settings.imageLoadRetries}
              options={[
                { value: 0, label: '0' },
                { value: 1, label: '1' },
                { value: 2, label: '2' },
                { value: 3, label: '3' },
              ]}
              onSelect={(imageLoadRetries) => updateSettings({ imageLoadRetries })}
            />,
          ]}
        />
      </View>
    )
  }

  // Storage & About
  const foldSummary = duo.verticalFold
    ? `Vertical (x=${Math.round(duo.verticalFold.left)}, w=${Math.round(duo.verticalFold.width)})`
    : duo.horizontalFold
      ? `Horizontal (y=${Math.round(duo.horizontalFold.top)}, h=${Math.round(duo.horizontalFold.height)})`
      : 'Flat'

  return (
    <View layout={{ gap: 20 }}>
      {banner}

      <InsetGroup
        header="Storage"
        footer="Reset Preferences restores appearance, reader, and browsing defaults without signing you out."
        rows={[
          <ActionRow
            title="Clear Image Cache"
            onTap={() => {
              clearImageLoaderCache()
              setNotice('Cleared decoded image cache.')
            }}
          />,
          <ActionRow
            title="Clear Reading History"
            destructive
            onTap={() => {
              clearHistory()
              setNotice('Cleared reading history and progress.')
            }}
          />,
          <ActionRow
            title="Reset Preferences"
            destructive
            onTap={() => {
              resetPreferences()
              setNotice('Preferences reset to defaults.')
            }}
          />,
        ]}
      />

      <InsetGroup
        header="iPhone Duo Telemetry"
        rows={[
          <InfoRow title="Window" value={`${Math.round(duo.width)} × ${Math.round(duo.height)} pt (@${duo.scale}x)`} />,
          <InfoRow title="Pose" value={duo.isWideLandscape ? 'Wide Landscape' : 'Compact / Portrait'} />,
          <InfoRow title="Vertical Tab Bar" value={duo.hasVerticalBar ? 'Detected' : 'Standard'} />,
          <InfoRow title="Hinge" value={foldSummary} />,
        ]}
      />

      <InsetGroup
        header="About"
        rows={[
          <InfoRow title="App" value="JHenTai Nitro" />,
          <InfoRow title="Version" value="0.3.2 (Build 8)" />,
          <InfoRow title="Bundle ID" value="top.jtmonster.jhentai.nitro" />,
        ]}
      />
    </View>
  )
}

export function SettingsSectionScreen() {
  const p = useApplePalette()
  const insets = useSafeAreaInsets()
  const route = useRoute<any>()
  const category: SettingsCategoryId = route.params?.category ?? 'account'

  return (
    <View
      layout={{
        flex: 1,
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      style={{ background: p.bg }}
    >
      <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
        <View layout={{ padding: 16, paddingBottom: insets.bottom + 32 }}>
          <SettingsCategoryContent category={category} />
        </View>
      </AppScrollView>
    </View>
  )
}

export function SettingsScreen() {
  const p = useApplePalette()
  const duo = useDuoMetrics()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const store = useAppStore()
  const { settings } = store
  const loggedIn = hasLoggedIn(settings)
  const hasIgneous = isValidIgneous(settings.igneous)

  const [selectedCategory, setSelectedCategory] = useState<SettingsCategoryId>('account')

  const openCategory = (cat: SettingsCategoryId) => {
    if (duo.isWideLandscape) {
      setSelectedCategory(cat)
    } else {
      navigation.navigate('SettingsSection', {
        category: cat,
        title: CATEGORY_TITLES[cat],
      })
    }
  }

  const profileInitial = (settings.userName?.trim()[0] || (loggedIn ? 'E' : 'J')).toUpperCase()
  const themeSummary =
    settings.themeMode === 'system' ? 'System' : settings.themeMode === 'dark' ? 'Dark' : 'Light'
  const readerSummary = settings.autoBookModeInLandscape
    ? settings.readingOrder === 'rtl'
      ? 'Book RTL'
      : 'Book LTR'
    : 'Single'
  const feedSummary =
    settings.defaultFeed.charAt(0).toUpperCase() + settings.defaultFeed.slice(1)

  const sidebarContent = (isSplit: boolean) => (
    <View layout={{ gap: 18 }}>
      {/* Apple-style Account Profile Card */}
      <TapBox
        onTap={() =>
          loggedIn ? openCategory('account') : navigation.navigate('Login', { initialTab: 'web' })
        }
        layout={{
          padding: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        }}
        style={{
          background: p.card,
          cornerRadius: 16,
        }}
      >
        <View
          layout={{
            width: 48,
            height: 48,
            alignItems: 'center',
            justifyContent: 'center',
          }}
          style={{
            cornerRadius: 24,
            background: loggedIn ? '#d946ef' : p.blue,
          }}
        >
          <Text fontSize={20} fontWeight="bold" color="#ffffff">
            {profileInitial}
          </Text>
        </View>
        <View layout={{ flex: 1, gap: 2 }}>
          <Text
            fontSize={16}
            fontWeight="semibold"
            color={p.text}
            numberOfLines={1}
          >
            {loggedIn ? settings.userName || `Member #${settings.ipbMemberId}` : 'Sign in to E-Hentai'}
          </Text>
          <Text
            fontSize={12.5}
            color={p.secondary}
            numberOfLines={1}
          >
            {loggedIn
              ? hasIgneous
                ? settings.useExHentai
                  ? 'ExHentai Active · Cookies Saved'
                  : 'E-Hentai Active · Igneous Ready'
                : 'E-Hentai Signed In'
              : 'Web Login, Password, or Cookies'}
          </Text>
        </View>
        <Text fontSize={18} fontWeight="semibold" color={p.chevron}>
          ›
        </Text>
      </TapBox>

      {/* Primary Settings Categories (Inset Grouped) */}
      <InsetGroup
        rows={[
          <SidebarCategoryRow
            glyph="EH"
            badgeBg="#007aff"
            title="Account & Site"
            detail={settings.useExHentai ? 'ExHentai' : 'E-Hentai'}
            selected={isSplit && selectedCategory === 'account'}
            showChevron={!isSplit}
            onTap={() => openCategory('account')}
          />,
          <SidebarCategoryRow
            glyph="Aa"
            badgeBg="#5856d6"
            title="Appearance"
            detail={themeSummary}
            selected={isSplit && selectedCategory === 'appearance'}
            showChevron={!isSplit}
            onTap={() => openCategory('appearance')}
          />,
          <SidebarCategoryRow
            glyph="BK"
            badgeBg="#ff9500"
            title="Reader & iPhone Duo"
            detail={readerSummary}
            selected={isSplit && selectedCategory === 'reader'}
            showChevron={!isSplit}
            onTap={() => openCategory('reader')}
          />,
          <SidebarCategoryRow
            glyph="BR"
            badgeBg="#34c759"
            title="Browsing & Comments"
            detail={feedSummary}
            selected={isSplit && selectedCategory === 'browsing'}
            showChevron={!isSplit}
            onTap={() => openCategory('browsing')}
          />,
          <SidebarCategoryRow
            glyph="DL"
            badgeBg="#00c7be"
            title="Downloads & H@H"
            detail={settings.preferredHHResolution === 'org' ? 'Original' : `${settings.preferredHHResolution}x`}
            selected={isSplit && selectedCategory === 'downloads'}
            showChevron={!isSplit}
            onTap={() => openCategory('downloads')}
          />,
        ]}
      />

      <InsetGroup
        rows={[
          <SidebarCategoryRow
            glyph="TG"
            badgeBg="#ff2d55"
            title="My Tags & Block Rules"
            detail={store.blockRules.length > 0 ? `${store.blockRules.length} rules` : `${store.myTags.length} tags`}
            selected={isSplit && selectedCategory === 'tagsBlocks'}
            showChevron={!isSplit}
            onTap={() => openCategory('tagsBlocks')}
          />,
          <SidebarCategoryRow
            glyph="LK"
            badgeBg="#32ade6"
            title="Security & Network"
            detail={settings.appLockEnabled ? 'Locked' : settings.privacyBlurEnabled ? 'Blur' : 'Off'}
            selected={isSplit && selectedCategory === 'security'}
            showChevron={!isSplit}
            onTap={() => openCategory('security')}
          />,
        ]}
      />

      <InsetGroup
        rows={[
          <SidebarCategoryRow
            glyph="i"
            badgeBg="#8e8e93"
            title="Storage & About"
            detail="v0.3.2"
            selected={isSplit && selectedCategory === 'storage'}
            showChevron={!isSplit}
            onTap={() => openCategory('storage')}
          />,
        ]}
      />
    </View>
  )

  // Apple iPadOS / iPhone Duo Master-Detail Split View when unfolded in wide landscape
  if (duo.isWideLandscape) {
    const usableW = Math.max(600, duo.width - insets.left - insets.right)
    const leftW = duo.verticalFold
      ? Math.max(260, Math.min(360, duo.verticalFold.left - insets.left))
      : Math.min(340, Math.floor(usableW * 0.38))
    const foldGap = duo.verticalFold ? Math.max(20, duo.verticalFold.width) : 1

    return (
      <View
        layout={{
          flex: 1,
          flexDirection: 'row',
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
        style={{ background: p.bg }}
      >
        {/* Left Sidebar */}
        <View layout={{ width: leftW }}>
          <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
            <View layout={{ padding: 16, paddingBottom: insets.bottom + 28 }}>
              {sidebarContent(true)}
            </View>
          </AppScrollView>
        </View>

        {/* Center Spine / Physical Fold Divider */}
        <View
          layout={{ width: foldGap }}
          style={{ background: duo.verticalFold ? '#000000' : p.separator }}
        />

        {/* Right Detail Pane */}
        <View layout={{ flex: 1 }}>
          <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
            <View layout={{ padding: 20, paddingBottom: insets.bottom + 36, gap: 16 }}>
              <Text fontSize={22} fontWeight="bold" color={p.text}>
                {CATEGORY_TITLES[selectedCategory]}
              </Text>
              <SettingsCategoryContent key={selectedCategory} category={selectedCategory} />
            </View>
          </AppScrollView>
        </View>
      </View>
    )
  }

  // Standard iOS Inset-Grouped Settings list on Portrait / Outer Display
  return (
    <View
      layout={{
        flex: 1,
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      style={{ background: p.bg }}
    >
      <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
        <View layout={{ padding: 16, paddingBottom: insets.bottom + 32 }}>
          {sidebarContent(false)}
        </View>
      </AppScrollView>
    </View>
  )
}
