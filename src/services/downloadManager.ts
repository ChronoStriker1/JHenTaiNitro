import { getCookieHeaderForUrl } from './cookiePolicy'
import { nativeOfflineFiles } from './duo'
import {
  fetchGalleryDetail,
  ImageLimitError,
  resolveFullImageUrl,
  type GalleryDetail,
  type GalleryPageThumb,
} from './ehApi'
import {
  getCookieHeader,
  getOfflineGallery,
  getStoreState,
  patchOfflineGallery,
  registerBeforeClearOfflineGalleries,
  removeOfflineGallery,
  upsertOfflineGallery,
  type OfflineGalleryRecord,
} from './store'

const activeControllers = new Map<number, { paused: boolean; cancelled: boolean }>()

export function cancelAllOfflineDownloads(): void {
  for (const ctrl of activeControllers.values()) {
    ctrl.cancelled = true
  }
  activeControllers.clear()
}

registerBeforeClearOfflineGalleries(cancelAllOfflineDownloads)

function padPage(idx: number): string {
  return String(idx + 1).padStart(4, '0')
}

async function runDownloadLoop(gid: number, seedDetail?: GalleryDetail): Promise<void> {
  const existingCtrl = activeControllers.get(gid)
  if (existingCtrl && !existingCtrl.paused && !existingCtrl.cancelled) {
    return
  }

  const ctrl = { paused: false, cancelled: false }
  activeControllers.set(gid, ctrl)
  const isCurrent = () => activeControllers.get(gid) === ctrl

  const cleanupIfDeleted = () => {
    if (!getOfflineGallery(gid)) {
      nativeOfflineFiles.deleteDirectory(String(gid))
    }
  }

  const record = getOfflineGallery(gid)
  if (!record) {
    if (isCurrent()) activeControllers.delete(gid)
    return
  }

  patchOfflineGallery(gid, { status: 'downloading', error: undefined })

  try {
    const cookieHeader = getCookieHeader()
    const settings = getStoreState().settings

    const coverRel = `${gid}/cover.jpg`
    if (record.coverUrl && !nativeOfflineFiles.exists(coverRel)) {
      if (ctrl.cancelled || !isCurrent()) {
        if (ctrl.cancelled) cleanupIfDeleted()
        return
      }
      const ok = await nativeOfflineFiles.download(
        record.coverUrl,
        coverRel,
        getCookieHeaderForUrl(record.coverUrl, cookieHeader),
      )
      if (ctrl.cancelled) {
        cleanupIfDeleted()
        return
      }
      if (!isCurrent()) return
      if (ok) {
        patchOfflineGallery(gid, { localCoverPath: coverRel })
      }
    } else if (nativeOfflineFiles.exists(coverRel) && !record.localCoverPath) {
      if (!isCurrent()) return
      patchOfflineGallery(gid, { localCoverPath: coverRel })
    }

    let thumbs: GalleryPageThumb[] = seedDetail?.thumbnails ? [...seedDetail.thumbnails] : []
    let expectedPages = Math.max(record.pageCount, thumbs.length)
    let thumbPage = seedDetail?.loadedThumbPages ?? 0

    if (thumbs.length === 0) {
      if (ctrl.paused || ctrl.cancelled || !isCurrent()) {
        if (ctrl.cancelled) cleanupIfDeleted()
        return
      }
      const d = await fetchGalleryDetail({
        gid: record.gid,
        token: record.token,
        thumbPage: 0,
        useEx: settings.useExHentai,
        redirectToEhOnFallback: settings.redirectToEhOnFallback,
        cookieHeader,
      })
      if (ctrl.cancelled) {
        cleanupIfDeleted()
        return
      }
      if (!isCurrent()) return
      thumbs = [...d.thumbnails]
      expectedPages = Math.max(d.pageCount, thumbs.length)
      thumbPage = d.loadedThumbPages
      patchOfflineGallery(gid, { pageCount: expectedPages })
    }

    while (thumbs.length < expectedPages) {
      if (ctrl.paused || ctrl.cancelled || !isCurrent()) break
      const more = await fetchGalleryDetail({
        gid: record.gid,
        token: record.token,
        thumbPage,
        useEx: settings.useExHentai,
        redirectToEhOnFallback: settings.redirectToEhOnFallback,
        cookieHeader,
      })
      if (ctrl.cancelled || !isCurrent()) break
      if (more.thumbnails.length === 0) break
      const seen = new Set(thumbs.map((t) => t.index))
      const added = more.thumbnails.filter((t) => !seen.has(t.index))
      if (added.length === 0) break
      thumbs = [...thumbs, ...added].sort((a, b) => a.index - b.index)
      thumbPage += 1
    }

    if (ctrl.cancelled) {
      cleanupIfDeleted()
      return
    }
    if (!isCurrent()) return

    const latestRec = getOfflineGallery(gid)
    const pageUrls: Record<number, string> = { ...(latestRec?.pageUrls ?? {}) }
    for (const t of thumbs) {
      if (t.pageUrl) pageUrls[t.index] = t.pageUrl
    }
    if (Object.keys(pageUrls).length > 0) {
      patchOfflineGallery(gid, { pageUrls })
    }

    const pagePaths: Record<number, string> = { ...(latestRec?.pagePaths ?? {}) }
    let completedCount = Object.keys(pagePaths).filter((k) => {
      const p = pagePaths[Number(k)]
      return p && nativeOfflineFiles.exists(p)
    }).length

    for (const thumb of thumbs) {
      if (ctrl.cancelled) {
        cleanupIfDeleted()
        return
      }
      if (!isCurrent()) return
      if (ctrl.paused) {
        patchOfflineGallery(gid, { status: 'paused', downloadedPages: completedCount, pagePaths })
        return
      }

      const relPath = `${gid}/p${padPage(thumb.index)}.jpg`
      if (pagePaths[thumb.index] && nativeOfflineFiles.exists(pagePaths[thumb.index])) {
        continue
      }
      if (nativeOfflineFiles.exists(relPath)) {
        pagePaths[thumb.index] = relPath
        completedCount += 1
        patchOfflineGallery(gid, { downloadedPages: completedCount, pagePaths: { ...pagePaths } })
        continue
      }

      let downloaded = false
      for (let attempt = 0; attempt < 2 && !downloaded; attempt++) {
        if (ctrl.paused || ctrl.cancelled || !isCurrent()) break
        try {
          const imgUrl = await resolveFullImageUrl(thumb.pageUrl, cookieHeader, {
            loadOriginal: settings.downloadOriginalByDefault,
            forceReload: attempt > 0,
          })
          if (ctrl.cancelled) {
            cleanupIfDeleted()
            return
          }
          if (!isCurrent() || ctrl.paused) break
          downloaded = await nativeOfflineFiles.download(
            imgUrl,
            relPath,
            getCookieHeaderForUrl(imgUrl, cookieHeader),
          )
          if (ctrl.cancelled) {
            cleanupIfDeleted()
            return
          }
          if (!isCurrent()) return
        } catch (err) {
          if (err instanceof ImageLimitError) {
            throw err
          }
          downloaded = false
        }
      }

      if (ctrl.cancelled) {
        cleanupIfDeleted()
        return
      }
      if (!isCurrent()) return

      if (downloaded) {
        pagePaths[thumb.index] = relPath
        completedCount += 1
        patchOfflineGallery(gid, {
          downloadedPages: completedCount,
          pagePaths: { ...pagePaths },
        })
      }
    }

    if (ctrl.cancelled) {
      cleanupIfDeleted()
      return
    }
    if (!isCurrent()) return
    if (ctrl.paused) {
      patchOfflineGallery(gid, { status: 'paused', downloadedPages: completedCount, pagePaths })
      return
    }

    const totalTarget = Math.max(expectedPages, thumbs.length)
    patchOfflineGallery(gid, {
      status: completedCount >= totalTarget && totalTarget > 0 ? 'completed' : 'error',
      downloadedPages: completedCount,
      pageCount: totalTarget,
      pagePaths,
      error:
        completedCount < totalTarget
          ? `Downloaded ${completedCount}/${totalTarget} pages. Tap Resume to retry missing pages.`
          : undefined,
    })
  } catch (e) {
    if (ctrl.cancelled) {
      cleanupIfDeleted()
      return
    }
    if (isCurrent()) {
      patchOfflineGallery(gid, {
        status: 'error',
        error: e instanceof Error ? e.message : String(e),
      })
    }
  } finally {
    if (isCurrent()) {
      activeControllers.delete(gid)
    }
  }
}

export function startOfflineDownload(detail: GalleryDetail, group?: string): void {
  const existing = getOfflineGallery(detail.gid)
  const targetGroup = group?.trim() || existing?.group || getStoreState().settings.defaultDownloadGroup || 'Default'
  const seedPageUrls: Record<number, string> = { ...(existing?.pageUrls ?? {}) }
  for (const t of detail.thumbnails) {
    if (t.pageUrl) seedPageUrls[t.index] = t.pageUrl
  }

  const record: OfflineGalleryRecord = existing
    ? {
        ...existing,
        group: targetGroup,
        status: 'queued',
        error: undefined,
        pageUrls: seedPageUrls,
      }
    : {
        gid: detail.gid,
        token: detail.token,
        url: detail.url,
        title: detail.title,
        japaneseTitle: detail.japaneseTitle,
        category: detail.category,
        uploader: detail.uploader,
        publishTime: detail.publishTime,
        rating: detail.rating,
        pageCount: detail.pageCount,
        fileSize: detail.fileSize,
        coverUrl: detail.coverUrl,
        group: targetGroup,
        status: 'queued',
        downloadedPages: 0,
        addedAt: Date.now(),
        pagePaths: {},
        pageUrls: seedPageUrls,
        tags: detail.tags,
        tagsByNamespace: detail.tagsByNamespace,
      }

  upsertOfflineGallery(record)
  void runDownloadLoop(detail.gid, detail)
}

export function pauseOfflineDownload(gid: number): void {
  const ctrl = activeControllers.get(gid)
  if (ctrl) {
    ctrl.paused = true
  }
  patchOfflineGallery(gid, { status: 'paused' })
}

export function resumeOfflineDownload(gid: number): void {
  const rec = getOfflineGallery(gid)
  if (!rec) return
  void runDownloadLoop(gid)
}

export function deleteOfflineDownload(gid: number): void {
  const ctrl = activeControllers.get(gid)
  if (ctrl) {
    ctrl.cancelled = true
    activeControllers.delete(gid)
  }
  removeOfflineGallery(gid)
}

export function getOfflinePageLocalUri(gid: number, pageIndex: number): string | undefined {
  const rec = getOfflineGallery(gid)
  if (!rec) return undefined
  const rel = rec.pagePaths[pageIndex]
  if (!rel) return undefined
  if (!nativeOfflineFiles.exists(rel)) return undefined
  return `local://${rel}`
}
