import { useEffect, useRef, useState } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import {
  Text,
  TextInput,
  useSafeAreaInsets,
  View,
  type TextInputRef,
} from 'nitro-ui-renderer'
import { AppScrollView, GlassButton, TapBox, useTheme } from '../components/ui'
import {
  dismissKeyboard,
  isValidIgneous,
  nativeAuth,
  nativeClipboard,
  parseCookieString,
} from '../services/duo'
import { applyLoginResult, useAppStore } from '../services/store'

type LoginTab = 'password' | 'cookie' | 'web'
type CookieVerifyMode = 'normal' | 'webview' | 'skip'

export function LoginScreen() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()
  const { settings } = useAppStore()

  const initialTab: LoginTab = route.params?.initialTab ?? 'web'
  const [tab, setTab] = useState<LoginTab>(initialTab)
  const [busy, setBusy] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Password tab state
  const [userName, setUserName] = useState('')
  const [password, setPassword] = useState('')

  // Cookie tab state
  const [ipbMemberId, setIpbMemberId] = useState(settings.ipbMemberId)
  const [ipbPassHash, setIpbPassHash] = useState(settings.ipbPassHash)
  const [igneous, setIgneous] = useState(settings.igneous)
  const [verifyMode, setVerifyMode] = useState<CookieVerifyMode>('normal')

  const memberIdRef = useRef<TextInputRef | null>(null)
  const passHashRef = useRef<TextInputRef | null>(null)
  const igneousRef = useRef<TextInputRef | null>(null)

  // Auto-detect cookies from clipboard on mount, matching original JHenTai's _autoDetectClipboard
  useEffect(() => {
    const clip = nativeClipboard.get()
    if (!clip) return
    const parsed = parseCookieString(clip)
    if (parsed.ipbMemberId) {
      setIpbMemberId(parsed.ipbMemberId)
      memberIdRef.current?.setText(parsed.ipbMemberId)
      if (parsed.ipbPassHash) {
        setIpbPassHash(parsed.ipbPassHash)
        passHashRef.current?.setText(parsed.ipbPassHash)
      }
      if (parsed.igneous) {
        setIgneous(parsed.igneous)
        igneousRef.current?.setText(parsed.igneous)
      }
      setTab('cookie')
      setStatusMessage('Detected E-Hentai cookies from clipboard.')
    }
  }, [])

  const syncCookieRefs = (m?: string, p?: string, ig?: string) => {
    if (m !== undefined) {
      setIpbMemberId(m)
      memberIdRef.current?.setText(m)
    }
    if (p !== undefined) {
      setIpbPassHash(p)
      passHashRef.current?.setText(p)
    }
    if (ig !== undefined) {
      setIgneous(ig)
      igneousRef.current?.setText(ig)
    }
  }

  const handlePasteAndParse = () => {
    dismissKeyboard()
    setErrorMessage(null)
    const clip = nativeClipboard.get()
    if (!clip || !clip.trim()) {
      setErrorMessage('Clipboard is empty.')
      return
    }
    const parsed = parseCookieString(clip)
    if (!parsed.ipbMemberId && !parsed.ipbPassHash && !parsed.igneous) {
      setErrorMessage('Could not find ipb_member_id, ipb_pass_hash, or igneous in clipboard.')
      return
    }
    syncCookieRefs(parsed.ipbMemberId, parsed.ipbPassHash, parsed.igneous)
    setStatusMessage('Parsed cookies from clipboard.')
  }

  const handlePasswordLogin = async () => {
    if (busy) return
    dismissKeyboard()
    setErrorMessage(null)
    setStatusMessage(null)
    if (!userName.trim() || !password) {
      setErrorMessage('Please enter both username and password.')
      return
    }
    setBusy(true)
    try {
      const res = await nativeAuth.loginWithPassword(userName.trim(), password)
      if (!res.success) {
        setErrorMessage(res.error ?? 'Login failed.')
        return
      }
      applyLoginResult(res)
      setStatusMessage(
        res.igneous
          ? `Signed in as ${res.userName ?? userName} with ExHentai igneous cookie.`
          : `Signed in as ${res.userName ?? userName} (E-Hentai).`,
      )
      navigation.goBack()
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const handleCookieLogin = async () => {
    if (busy) return
    dismissKeyboard()
    setErrorMessage(null)
    setStatusMessage(null)

    const m = ipbMemberId.trim()
    const p = ipbPassHash.trim()
    const ig = igneous.trim()
    if (!m || !p) {
      setErrorMessage('ipb_member_id and ipb_pass_hash are required.')
      return
    }

    if (verifyMode === 'skip') {
      applyLoginResult({
        success: true,
        ipbMemberId: m,
        ipbPassHash: p,
        igneous: isValidIgneous(ig) ? ig : undefined,
        userName: settings.userName || 'EHUser',
      })
      setStatusMessage('Saved cookies without online verification.')
      navigation.goBack()
      return
    }

    setBusy(true)
    try {
      const res =
        verifyMode === 'webview'
          ? await nativeAuth.verifyCookiesViaWebView(m, p, ig)
          : await nativeAuth.verifyCookiesOnline(m, p, ig)
      if (!res.success) {
        setErrorMessage(res.error ?? 'Cookie verification failed.')
        return
      }
      applyLoginResult(res)
      navigation.goBack()
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const handleWebLogin = async () => {
    if (busy) return
    dismissKeyboard()
    setErrorMessage(null)
    setStatusMessage(null)
    setBusy(true)
    try {
      const res = await nativeAuth.openWebLogin()
      if (!res.success) {
        if (res.error && res.error !== 'Cancelled.') {
          setErrorMessage(res.error)
        }
        return
      }
      applyLoginResult(res)
      navigation.goBack()
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View
      layout={{ flex: 1, paddingLeft: insets.left, paddingRight: insets.right }}
      style={{ background: theme.bg }}
    >
      <AppScrollView contentInsetAdjustmentBehavior="automatic" layout={{ flex: 1 }}>
        <View layout={{ padding: 16, paddingBottom: insets.bottom + 36, gap: 14, alignItems: 'center' }}>
          <View layout={{ width: '100%', maxWidth: 520, gap: 14 }}>
            {/* Header */}
            <View layout={{ alignItems: 'center', gap: 4, paddingVertical: 4 }}>
              <Text fontSize={26} fontWeight="bold" color={theme.text}>
                E-Hentai / ExHentai Login
              </Text>
              <Text fontSize={12.5} color={theme.textMuted}>
                Same login &amp; cookie retrieval methods as original JHenTai
              </Text>
            </View>

            {/* 3-Tab Switcher: Password | Cookie | Web */}
            <View
              layout={{ flexDirection: 'row', padding: 4, gap: 4 }}
              style={{ background: theme.surfaceAlt, cornerRadius: 14 }}
            >
              {(
                [
                  { id: 'password', label: 'Password' },
                  { id: 'cookie', label: 'Cookie' },
                  { id: 'web', label: 'Web Login' },
                ] as { id: LoginTab; label: string }[]
              ).map((item) => {
                const selected = tab === item.id
                return (
                  <TapBox
                    key={item.id}
                    onTap={() => {
                      dismissKeyboard()
                      setTab(item.id)
                      setErrorMessage(null)
                    }}
                    layout={{ flex: 1, paddingVertical: 9, alignItems: 'center' }}
                    style={{
                      cornerRadius: 11,
                      background: selected ? theme.surface : 'transparent',
                    }}
                  >
                    <Text
                      fontSize={13.5}
                      fontWeight={selected ? 'bold' : 'medium'}
                      color={selected ? theme.text : theme.textMuted}
                    >
                      {item.label}
                    </Text>
                  </TapBox>
                )
              })}
            </View>

            {/* Status / Error banners */}
            {statusMessage ? (
              <View
                layout={{ padding: 12 }}
                style={{ background: 'rgba(37, 99, 235, 0.14)', cornerRadius: 12 }}
              >
                <Text fontSize={12.5} color={theme.accent}>
                  {statusMessage}
                </Text>
              </View>
            ) : null}

            {errorMessage ? (
              <View
                layout={{ padding: 12 }}
                style={{ background: 'rgba(220, 38, 38, 0.14)', cornerRadius: 12 }}
              >
                <Text fontSize={12.5} color="#dc2626">
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {/* TAB 1: PASSWORD LOGIN */}
            {tab === 'password' ? (
              <View
                layout={{ padding: 16, gap: 12 }}
                style={{ background: theme.surface, cornerRadius: 16, borderColor: theme.border }}
              >
                <Text fontSize={13} color={theme.textMuted}>
                  Signs into forums.e-hentai.org directly, captures ipb_member_id &amp; ipb_pass_hash, and automatically requests igneous from exhentai.org.
                </Text>

                <View layout={{ gap: 6 }}>
                  <Text fontSize={12} fontWeight="semibold" color={theme.textMuted}>
                    Username
                  </Text>
                  <View
                    layout={{ height: 42, paddingHorizontal: 12, justifyContent: 'center' }}
                    style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
                  >
                    <TextInput
                      defaultValue={userName}
                      placeholder="E-Hentai forum username"
                      onTextChanged={(c) => setUserName(c.text)}
                      layout={{ flex: 1, height: 38 }}
                    />
                  </View>
                </View>

                <View layout={{ gap: 6 }}>
                  <Text fontSize={12} fontWeight="semibold" color={theme.textMuted}>
                    Password
                  </Text>
                  <View
                    layout={{ height: 42, paddingHorizontal: 12, justifyContent: 'center' }}
                    style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
                  >
                    <TextInput
                      defaultValue={password}
                      placeholder="Password"
                      onTextChanged={(c) => setPassword(c.text)}
                      layout={{ flex: 1, height: 38 }}
                    />
                  </View>
                </View>

                <GlassButton
                  label={busy ? 'Signing in...' : 'Login & Retrieve Cookies'}
                  active
                  onTap={handlePasswordLogin}
                  layout={{ height: 44, marginTop: 4 }}
                />
              </View>
            ) : null}

            {/* TAB 2: COOKIE LOGIN + PASTE & PARSE + 3 VERIFICATION MODES */}
            {tab === 'cookie' ? (
              <View
                layout={{ padding: 16, gap: 12 }}
                style={{ background: theme.surface, cornerRadius: 16, borderColor: theme.border }}
              >
                <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <Text fontSize={13} color={theme.textMuted} layout={{ flex: 1 }}>
                    Enter cookies manually or paste a raw cookie string from your browser.
                  </Text>
                  <GlassButton label="Paste & Parse" onTap={handlePasteAndParse} />
                </View>

                <View layout={{ gap: 6 }}>
                  <Text fontSize={12} fontWeight="semibold" color={theme.textMuted}>
                    ipb_member_id *
                  </Text>
                  <View
                    layout={{ height: 40, paddingHorizontal: 12, justifyContent: 'center' }}
                    style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
                  >
                    <TextInput
                      ref={memberIdRef as any}
                      defaultValue={ipbMemberId}
                      placeholder="Required"
                      onTextChanged={(c) => setIpbMemberId(c.text)}
                      layout={{ flex: 1, height: 36 }}
                    />
                  </View>
                </View>

                <View layout={{ gap: 6 }}>
                  <Text fontSize={12} fontWeight="semibold" color={theme.textMuted}>
                    ipb_pass_hash *
                  </Text>
                  <View
                    layout={{ height: 40, paddingHorizontal: 12, justifyContent: 'center' }}
                    style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
                  >
                    <TextInput
                      ref={passHashRef as any}
                      defaultValue={ipbPassHash}
                      placeholder="Required"
                      onTextChanged={(c) => setIpbPassHash(c.text)}
                      layout={{ flex: 1, height: 36 }}
                    />
                  </View>
                </View>

                <View layout={{ gap: 6 }}>
                  <Text fontSize={12} fontWeight="semibold" color={theme.textMuted}>
                    igneous (Optional — auto-fetched from ExHentai if blank)
                  </Text>
                  <View
                    layout={{ height: 40, paddingHorizontal: 12, justifyContent: 'center' }}
                    style={{ background: theme.surfaceAlt, cornerRadius: 10 }}
                  >
                    <TextInput
                      ref={igneousRef as any}
                      defaultValue={igneous}
                      placeholder="Optional (leave blank to retrieve automatically)"
                      onTextChanged={(c) => setIgneous(c.text)}
                      layout={{ flex: 1, height: 36 }}
                    />
                  </View>
                </View>

                {/* 3 Verification Radios matching original JHenTai */}
                <View layout={{ gap: 6, marginTop: 4 }}>
                  <Text fontSize={12} fontWeight="bold" color={theme.textMuted}>
                    VERIFICATION METHOD
                  </Text>
                  {(
                    [
                      {
                        id: 'normal',
                        title: 'Online Verification',
                        subtitle: 'Verifies via E-Hentai forums & fetches igneous automatically',
                      },
                      {
                        id: 'webview',
                        title: 'Online Verification (WebView Assist)',
                        subtitle: 'Uses native WKWebView to pass Cloudflare / cookie checks',
                      },
                      {
                        id: 'skip',
                        title: 'Skip Verification',
                        subtitle: 'Save cookies directly without checking',
                      },
                    ] as { id: CookieVerifyMode; title: string; subtitle: string }[]
                  ).map((opt) => {
                    const active = verifyMode === opt.id
                    return (
                      <TapBox
                        key={opt.id}
                        onTap={() => {
                          dismissKeyboard()
                          setVerifyMode(opt.id)
                        }}
                        layout={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          padding: 10,
                        }}
                        style={{
                          cornerRadius: 12,
                          background: active ? 'rgba(37, 99, 235, 0.12)' : theme.surfaceAlt,
                          borderColor: active ? theme.accent : 'transparent',
                        }}
                      >
                        <View
                          layout={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}
                          style={{
                            cornerRadius: 9,
                            borderColor: active ? theme.accent : theme.textMuted,
                            background: active ? theme.accent : 'transparent',
                          }}
                        >
                          {active ? (
                            <View
                              layout={{ width: 6, height: 6 }}
                              style={{ cornerRadius: 3, background: '#ffffff' }}
                            />
                          ) : null}
                        </View>
                        <View layout={{ flex: 1, gap: 1 }}>
                          <Text fontSize={13} fontWeight="semibold" color={theme.text}>
                            {opt.title}
                          </Text>
                          <Text fontSize={11.5} color={theme.textMuted}>
                            {opt.subtitle}
                          </Text>
                        </View>
                      </TapBox>
                    )
                  })}
                </View>

                <GlassButton
                  label={busy ? 'Verifying...' : 'Verify & Login'}
                  active
                  onTap={handleCookieLogin}
                  layout={{ height: 44, marginTop: 4 }}
                />
              </View>
            ) : null}

            {/* TAB 3: WEB LOGIN (NATIVE WKWEBVIEW) */}
            {tab === 'web' ? (
              <View
                layout={{ padding: 18, gap: 14, alignItems: 'center' }}
                style={{ background: theme.surface, cornerRadius: 16, borderColor: theme.border }}
              >
                <Text fontSize={16} fontWeight="bold" color={theme.text}>
                  Sign in via E-Hentai WebView
                </Text>
                <Text fontSize={13} color={theme.textMuted}>
                  Recommended if E-Hentai requires CAPTCHA or Cloudflare verification. Sign in normally on the official login page — JHenTai Nitro will automatically extract ipb_member_id, ipb_pass_hash, sk, and retrieve your ExHentai igneous cookie.
                </Text>
                <GlassButton
                  label={busy ? 'Opening Web Login...' : 'Launch Web Login'}
                  active
                  onTap={handleWebLogin}
                  layout={{ width: '100%', height: 44 }}
                />
              </View>
            ) : null}
          </View>
        </View>
      </AppScrollView>
    </View>
  )
}
