import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react'
import { useNavigation, useRoute } from 'nitro-ui-navigation'
import { Text, TextInput, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { AppScrollView, RemoteImage, TapBox, useTheme } from '../components/ui'
import {
  deleteOfflineDownload,
  pauseOfflineDownload,
  resumeOfflineDownload,
  startOfflineDownload,
} from '../services/downloadManager'
import { dismissKeyboard, nativeClipboard, openExternalUrl } from '../services/duo'
import {
  fetchArchiveInfo,
  requestHHDownload,
  requestUnlockArchive,
  type GalleryArchiveInfo,
  type GalleryDetail,
} from '../services/ehApi'
import {
  getCookieHeader,
  getReadProgress,
  hasLoggedIn,
  offlineRecordToDetail,
  patchOfflineGallery,
  useAppStore,
} from '../services/store'

function InsetCard({
  header,
  footer,
  rows,
}: {
  header?: string
  footer?: string
  rows: Array<ReactNode | null | undefined | false>
}) {
  const { dark } = useTheme()
  const card = dark ? '#1c1c1e' : '#ffffff'
  const sep = dark ? '#38383a' : '#e5e5ea'
  const sec = dark ? '#8e8e93' : '#6d6d72'
  const visible = rows.filter(Boolean) as ReactNode[]
  if (visible.length === 0) return null

  return (
    <View layout={{ gap: 6 }}>
      {header ? (
        <Text fontSize={12} color={sec} layout={{ marginLeft: 16, marginTop: 4 }}>
          {header.toUpperCase()}
        </Text>
      ) : null}
      <View layout={{ overflow: 'hidden' }} style={{ background: card, cornerRadius: 14 }}>
        {visible.map((row, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? (
              <View layout={{ height: 1, marginLeft: 16 }} style={{ background: sep }} />
            ) : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? (
        <Text fontSize={12} lineHeight={16} color={sec} layout={{ marginHorizontal: 16 }}>
          {footer}
        </Text>
      ) : null}
    </View>
  )
}

export function GalleryDownloadScreen() {
  const { dark } = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()
  const store = useAppStore()
  const { settings } = store
  const loggedIn = hasLoggedIn(settings)

  const detail: GalleryDetail = route.params.detail
  const offlineRec = store.offlineGalleries.find((g) => g.gid === detail.gid)
  const [downloadGroup, setDownloadGroup] = useState(
    offlineRec?.group || settings.defaultDownloadGroup || 'Default',
  )

  const bg = dark ? '#000000' : '#f2f2f7'
  const card = dark ? '#1c1c1e' : '#ffffff'
  const text = dark ? '#ffffff' : '#000000'
  const sec = dark ? '#8e8e93' : '#6d6d72'
  const blue = dark ? '#0a84ff' : '#007aff'
  const green = dark ? '#30d158' : '#34c759'
  const red = dark ? '#ff453a' : '#ff3b30'

  const [archiveInfo, setArchiveInfo] = useState<GalleryArchiveInfo | null>(null)
  const [loading, setLoading] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [unlockedUrl, setUnlockedUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadArchive = useCallback(async () => {
    if (!detail.archiveUrl) {
      setError('Archive / H@H link was not found on this gallery page. Sign in to E-Hentai or ExHentai first.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const info = await fetchArchiveInfo(detail.archiveUrl, getCookieHeader())
      setArchiveInfo(info)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [detail.archiveUrl])

  useEffect(() => {
    if (loggedIn && detail.archiveUrl) {
      loadArchive()
    }
  }, [loggedIn, detail.archiveUrl, loadArchive])

  const handleHH = async (resolution: string, label: string) => {
    if (!detail.archiveUrl || busyAction) return
    setBusyAction(`hh:${resolution}`)
    setError(null)
    setStatusMessage(null)
    try {
      const msg = await requestHHDownload(detail.archiveUrl, resolution, getCookieHeader())
      setStatusMessage(`H@H (${label}): ${msg}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusyAction(null)
    }
  }

  const handleArchive = async (isOriginal: boolean) => {
    if (!detail.archiveUrl || busyAction) return
    setBusyAction(isOriginal ? 'org' : 'res')
    setError(null)
    setStatusMessage(null)
    setUnlockedUrl(null)
    try {
      const res = await requestUnlockArchive(detail.archiveUrl, isOriginal, getCookieHeader())
      if (res.downloadUrl) {
        setUnlockedUrl(res.downloadUrl)
        setStatusMessage(`Archive unlocked (${isOriginal ? 'Original' : 'Resample'}).`)
        if (settings.openUnlockedArchiveInSafari) {
          openExternalUrl(res.downloadUrl)
        }
      } else {
        setError(res.message || 'Could not unlock archive.')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusyAction(null)
    }
  }

  const preferredHH = settings.preferredHHResolution
  const preferredArchive = settings.preferredArchiveQuality

  return (
    <View
      layout={{
        flex: 1,
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
      style={{ background: bg }}
    >
      <AppScrollView contentInsetAdjustmentBehavior="never" layout={{ flex: 1 }}>
        <View layout={{ padding: 16, paddingBottom: insets.bottom + 36, gap: 20, alignItems: 'center' }}>
          <View layout={{ width: '100%', maxWidth: 680, gap: 20 }}>
            {/* Gallery summary card */}
            <View
              layout={{ padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center' }}
              style={{ background: card, cornerRadius: 14 }}
            >
              <RemoteImage
                url={detail.coverUrl}
                layout={{ width: 54, height: 76 }}
                style={{ cornerRadius: 8 }}
                resizeMode="cover"
              />
              <View layout={{ flex: 1, gap: 4 }}>
                <Text fontSize={14.5} fontWeight="semibold" color={text} numberOfLines={2}>
                  {detail.title}
                </Text>
                <Text fontSize={12.5} color={sec}>
                  {`${detail.pageCount} pages${detail.fileSize ? ` · ${detail.fileSize}` : ''}`}
                </Text>
                {archiveInfo?.gpCount || archiveInfo?.creditCount ? (
                  <Text fontSize={12.5} fontWeight="semibold" color={blue}>
                    {`${archiveInfo.gpCount ?? '0'} GP · ${archiveInfo.creditCount ?? '0'} Credits`}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* In-App Offline Download */}
            <InsetCard
              header="In-App Offline Download"
              footer="Saves every page directly to local app storage so you can read offline anytime from Bookmarks → Offline Downloads."
              rows={[
                <View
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
                  <Text fontSize={15} color={text}>
                    Download Group
                  </Text>
                  <View
                    layout={{ width: 150, height: 34, paddingHorizontal: 10, justifyContent: 'center' }}
                    style={{ background: dark ? '#2c2c2e' : '#e5e5ea', cornerRadius: 8 }}
                  >
                    <TextInput
                      defaultValue={downloadGroup}
                      placeholder="Default"
                      onTextChanged={(c) => {
                        setDownloadGroup(c.text)
                        if (offlineRec) {
                          patchOfflineGallery(offlineRec.gid, { group: c.text.trim() || 'Default' })
                        }
                      }}
                      layout={{ flex: 1, height: 32 }}
                    />
                  </View>
                </View>,
                offlineRec ? (
                  <View layout={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
                    <View layout={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text fontSize={14} fontWeight="semibold" color={text}>
                        {offlineRec.status === 'completed'
                          ? 'Downloaded Offline'
                          : offlineRec.status === 'downloading'
                            ? 'Downloading Pages...'
                            : offlineRec.status === 'paused'
                              ? 'Download Paused'
                              : offlineRec.status === 'queued'
                                ? 'Queued...'
                                : 'Download Incomplete'}
                      </Text>
                      <Text fontSize={13} color={sec}>
                        {`${offlineRec.downloadedPages} / ${offlineRec.pageCount} pages`}
                      </Text>
                    </View>
                    <View
                      layout={{ height: 6, overflow: 'hidden' }}
                      style={{ cornerRadius: 3, background: dark ? '#2c2c2e' : '#e5e5ea' }}
                    >
                      <View
                        layout={{
                          width: `${offlineRec.pageCount > 0 ? Math.min(100, Math.round((offlineRec.downloadedPages / offlineRec.pageCount) * 100)) : 0}%`,
                          height: 6,
                        }}
                        style={{
                          background:
                            offlineRec.status === 'completed'
                              ? green
                              : offlineRec.status === 'error'
                                ? red
                                : blue,
                        }}
                      />
                    </View>
                    {offlineRec.error ? (
                      <Text fontSize={12} color={red}>
                        {offlineRec.error}
                      </Text>
                    ) : null}
                  </View>
                ) : null,
                !offlineRec ? (
                  <TapBox
                    onTap={() => {
                      dismissKeyboard()
                      startOfflineDownload(detail, downloadGroup)
                    }}
                    layout={{ minHeight: 46, paddingHorizontal: 16, justifyContent: 'center' }}
                  >
                    <Text fontSize={15} fontWeight="semibold" color={blue}>
                      {`Download Offline (${detail.pageCount} pages)`}
                    </Text>
                  </TapBox>
                ) : null,
                offlineRec && offlineRec.downloadedPages > 0 ? (
                  <TapBox
                    onTap={() => {
                      const d = offlineRecordToDetail(offlineRec)
                      const idx = getReadProgress(offlineRec.gid)
                      navigation.navigate('Reader', {
                        detail: d,
                        initialIndex: Math.max(0, Math.min(idx, Math.max(0, d.pageCount - 1))),
                      })
                    }}
                    layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                  >
                    <Text fontSize={15} fontWeight="semibold" color={green}>
                      Read Offline Copy
                    </Text>
                  </TapBox>
                ) : null,
                offlineRec && (offlineRec.status === 'downloading' || offlineRec.status === 'queued') ? (
                  <TapBox
                    onTap={() => pauseOfflineDownload(offlineRec.gid)}
                    layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                  >
                    <Text fontSize={15} color={blue}>
                      Pause Download
                    </Text>
                  </TapBox>
                ) : offlineRec && offlineRec.status !== 'completed' ? (
                  <TapBox
                    onTap={() => resumeOfflineDownload(offlineRec.gid)}
                    layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                  >
                    <Text fontSize={15} color={blue}>
                      Resume Download
                    </Text>
                  </TapBox>
                ) : null,
                offlineRec ? (
                  <TapBox
                    onTap={() => deleteOfflineDownload(offlineRec.gid)}
                    layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                  >
                    <Text fontSize={15} color={red}>
                      Delete Offline Copy
                    </Text>
                  </TapBox>
                ) : null,
              ]}
            />

            {/* Status / Error banners */}
            {statusMessage ? (
              <View
                layout={{ padding: 14, gap: 8 }}
                style={{ background: 'rgba(52, 199, 89, 0.16)', cornerRadius: 12 }}
              >
                <Text fontSize={13.5} color={green}>
                  {statusMessage}
                </Text>
                {unlockedUrl ? (
                  <View layout={{ flexDirection: 'row', gap: 12 }}>
                    <TapBox
                      onTap={() => openExternalUrl(unlockedUrl)}
                      layout={{ paddingHorizontal: 12, paddingVertical: 7 }}
                      style={{ cornerRadius: 10, background: blue }}
                    >
                      <Text fontSize={13} fontWeight="semibold" color="#ffffff">
                        Open in Safari
                      </Text>
                    </TapBox>
                    <TapBox
                      onTap={() => {
                        nativeClipboard.set(unlockedUrl)
                        setStatusMessage('Copied unlocked archive URL to clipboard.')
                      }}
                      layout={{ paddingHorizontal: 12, paddingVertical: 7 }}
                      style={{ cornerRadius: 10, background: card }}
                    >
                      <Text fontSize={13} fontWeight="semibold" color={blue}>
                        Copy Link
                      </Text>
                    </TapBox>
                  </View>
                ) : null}
              </View>
            ) : null}

            {error ? (
              <View
                layout={{ padding: 14 }}
                style={{ background: 'rgba(255, 59, 48, 0.14)', cornerRadius: 12 }}
              >
                <Text fontSize={13} color={red}>
                  {error}
                </Text>
              </View>
            ) : null}

            {!loggedIn ? (
              <InsetCard
                header="Account Required"
                footer="E-Hentai requires signing in to unlock Direct Archives or queue Hentai@Home downloads."
                rows={[
                  <View layout={{ paddingHorizontal: 16, paddingVertical: 14 }}>
                    <Text fontSize={14} color={text}>
                      Sign in under Settings → Account &amp; Site to use Direct Archive and H@H downloads.
                    </Text>
                  </View>,
                ]}
              />
            ) : loading ? (
              <View layout={{ paddingVertical: 32, alignItems: 'center' }}>
                <Text fontSize={14} color={sec}>
                  Loading archive &amp; H@H options...
                </Text>
              </View>
            ) : archiveInfo ? (
              <>
                {/* H@H (Hentai@Home) Download Section */}
                <InsetCard
                  header="Hentai@Home (H@H) Download"
                  footer="Queues this gallery directly to your linked H@H client at the chosen resolution. Your preferred default resolution is marked with ★."
                  rows={
                    archiveInfo.hhItems.length > 0
                      ? archiveInfo.hhItems.map((item) => {
                          const canTap = Boolean(item.resolution) && !busyAction
                          const isPreferred = item.resolution === preferredHH
                          const isBusy = busyAction === `hh:${item.resolution}`
                          return (
                            <TapBox
                              key={item.resolutionDesc}
                              onTap={
                                canTap && item.resolution
                                  ? () => handleHH(item.resolution!, item.resolutionDesc)
                                  : undefined
                              }
                              layout={{
                                minHeight: 48,
                                paddingHorizontal: 16,
                                paddingVertical: 10,
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                              }}
                            >
                              <View layout={{ flex: 1, gap: 2 }}>
                                <Text
                                  fontSize={15}
                                  fontWeight={isPreferred ? 'semibold' : 'regular'}
                                  color={canTap ? text : sec}
                                >
                                  {`${isPreferred ? '★ ' : ''}${item.resolutionDesc}`}
                                </Text>
                                <Text fontSize={12} color={sec}>
                                  {`${item.size} · ${item.cost}`}
                                </Text>
                              </View>
                              <Text fontSize={14} fontWeight="semibold" color={canTap ? blue : sec}>
                                {isBusy ? 'Queuing...' : item.resolution ? 'Queue H@H' : 'Unavailable'}
                              </Text>
                            </TapBox>
                          )
                        })
                      : [
                          <View layout={{ paddingHorizontal: 16, paddingVertical: 14 }}>
                            <Text fontSize={13.5} color={sec}>
                              No H@H options available for this account / gallery.
                            </Text>
                          </View>,
                        ]
                  }
                />

                {/* Direct Archive Download Section */}
                <InsetCard
                  header="Direct Archive Download (.zip)"
                  footer="Unlocks an official E-Hentai archive link and opens it in Safari / Files. Your preferred default quality is marked with ★."
                  rows={[
                    <TapBox
                      onTap={!busyAction ? () => handleArchive(true) : undefined}
                      layout={{
                        minHeight: 48,
                        paddingHorizontal: 16,
                        paddingVertical: 10,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <View layout={{ flex: 1, gap: 2 }}>
                        <Text
                          fontSize={15}
                          fontWeight={preferredArchive === 'original' ? 'semibold' : 'regular'}
                          color={text}
                        >
                          {`${preferredArchive === 'original' ? '★ ' : ''}Original Archive`}
                        </Text>
                        <Text fontSize={12} color={sec}>
                          {`${archiveInfo.originalSize} · ${archiveInfo.originalCost}`}
                        </Text>
                      </View>
                      <Text fontSize={14} fontWeight="semibold" color={blue}>
                        {busyAction === 'org' ? 'Unlocking...' : 'Download'}
                      </Text>
                    </TapBox>,
                    <TapBox
                      onTap={
                        !busyAction && archiveInfo.resampleSize !== 'N/A'
                          ? () => handleArchive(false)
                          : undefined
                      }
                      layout={{
                        minHeight: 48,
                        paddingHorizontal: 16,
                        paddingVertical: 10,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <View layout={{ flex: 1, gap: 2 }}>
                        <Text
                          fontSize={15}
                          fontWeight={preferredArchive === 'resample' ? 'semibold' : 'regular'}
                          color={archiveInfo.resampleSize !== 'N/A' ? text : sec}
                        >
                          {`${preferredArchive === 'resample' ? '★ ' : ''}Resample Archive`}
                        </Text>
                        <Text fontSize={12} color={sec}>
                          {`${archiveInfo.resampleSize} · ${archiveInfo.resampleCost}`}
                        </Text>
                      </View>
                      <Text
                        fontSize={14}
                        fontWeight="semibold"
                        color={archiveInfo.resampleSize !== 'N/A' ? blue : sec}
                      >
                        {busyAction === 'res'
                          ? 'Unlocking...'
                          : archiveInfo.resampleSize !== 'N/A'
                            ? 'Download'
                            : 'N/A'}
                      </Text>
                    </TapBox>,
                  ]}
                />
              </>
            ) : null}

            {/* Quick Links */}
            <InsetCard
              header="Gallery Links"
              rows={[
                <TapBox
                  onTap={() => openExternalUrl(detail.url)}
                  layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                >
                  <Text fontSize={15} color={blue}>
                    Open Gallery in Safari
                  </Text>
                </TapBox>,
                <TapBox
                  onTap={() => {
                    nativeClipboard.set(detail.url)
                    setStatusMessage('Copied gallery URL to clipboard.')
                  }}
                  layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                >
                  <Text fontSize={15} color={blue}>
                    Copy Gallery URL
                  </Text>
                </TapBox>,
                loggedIn && detail.archiveUrl ? (
                  <TapBox
                    onTap={loadArchive}
                    layout={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' }}
                  >
                    <Text fontSize={15} color={blue}>
                      Refresh Archive &amp; H@H Costs
                    </Text>
                  </TapBox>
                ) : null,
              ]}
            />
          </View>
        </View>
      </AppScrollView>
    </View>
  )
}
