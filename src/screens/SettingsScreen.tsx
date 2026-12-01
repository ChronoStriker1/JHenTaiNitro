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
import { clearImageLoaderCache } from '../services/imageCache'
import {
  clearHistory,
  getCookieHeader,
  hasLoggedIn,
  logoutAccount,
  updateSettings,
  useAppStore,
} from '../services/store'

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
        <View layout={{ padding: 16, paddingBottom: insets.bottom + 32, gap: 12 }}>
          <Text fontSize={13} fontWeight="bold" color={theme.textMuted}>
            ACCOUNT &amp; EXHENTAI COOKIES
          </Text>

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

          <Text fontSize={13} fontWeight="bold" color={theme.textMuted} layout={{ marginTop: 8 }}>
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
