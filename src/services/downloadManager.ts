import { getCookieHeaderForUrl } from './cookiePolicy'
import { nativeOfflineFiles } from './duo'
import {
  fetchGalleryDetail,
  resolveFullImageUrl,
  type GalleryDetail,
  type GalleryPageThumb,
} from './ehApi'
import {
  getCookieHeader,
  getOfflineGallery,
  getStoreState,
  patchOfflineGallery,
  removeOfflineGallery,
  upsertOfflineGallery,
  type OfflineGalleryRecord,
} from './store'

const activeControllers = new Map<number, { paused: boolean; cancelled: boolean }>()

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

  const record = getOfflineGallery(gid)
  if (!record) {
    activeControllers.delete(gid)
    return
  }

  patchOfflineGallery(gid, { status: 'downloading', error: undefined })

  try {
    const cookieHeader = getCookieHeader()
    const settings = getStoreState().settings

    // 1. Download cover if not already saved locally
    const coverRel = `${gid}/cover.jpg`
    if (record.coverUrl && !nativeOfflineFiles.exists(coverRel)) {
      const ok = await nativeOfflineFiles.download(
        record.coverUrl,
        coverRel,
        getCookieHeaderForUrl(record.coverUrl, cookieHeader),
      )
      if (ok) {
        patchOfflineGallery(gid, { localCoverPath: coverRel })
      }
    } else if (nativeOfflineFiles.exists(coverRel) && !record.localCoverPath) {
      patchOfflineGallery(gid, { localCoverPath: coverRel })
    }

    // 2. Collect all page URLs (fetching remaining thumbnail pages if needed)
    let thumbs: GalleryPageThumb[] = seedDetail?.thumbnails ? [...seedDetail.thumbnails] : []
    let expectedPages = Math.max(record.pageCount, thumbs.length)
    let thumbPage = seedDetail?.loadedThumbPages ?? 0

    if (thumbs.length === 0) {
      const d = await fetchGalleryDetail({
        gid: record.gid,
        token: record.token,
        thumbPage: 0,
        useEx: settings.useExHentai,
        redirectToEhOnFallback: settings.redirectToEhOnFallback,
        cookieHeader,
      })
      thumbs = [...d.thumbnails]
      expectedPages = Math.max(d.pageCount, thumbs.length)
      thumbPage = d.loadedThumbPages
      patchOfflineGallery(gid, { pageCount: expectedPages })
    }

    while (thumbs.length < expectedPages && thumbPage < 40) {
      if (ctrl.paused || ctrl.cancelled) break
      const more = await fetchGalleryDetail({
        gid: record.gid,
        token: record.token,
        thumbPage,
        useEx: settings.useExHentai,
        redirectToEhOnFallback: settings.redirectToEhOnFallback,
        cookieHeader,
      })
      if (more.thumbnails.length === 0) break
      const seen = new Set(thumbs.map((t) => t.index))
      const added = more.thumbnails.filter((t) => !seen.has(t.index))
      if (added.length === 0) break
      thumbs = [...thumbs, ...added].sort((a, b) => a.index - b.index)
      thumbPage += 1
    }

    // 3. Download each page sequentially (gentle on E-Hentai rate limits, resumable)
    const latestRec = getOfflineGallery(gid)
    const pagePaths: Record<number, string> = { ...(latestRec?.pagePaths ?? {}) }
    let completedCount = Object.keys(pagePaths).filter((k) => {
      const p = pagePaths[Number(k)]
      return p && nativeOfflineFiles.exists(p)
    }).length

    for (const thumb of thumbs) {
      if (ctrl.cancelled) {
        activeControllers.delete(gid)
        return
      }
      if (ctrl.paused) {
        patchOfflineGallery(gid, { status: 'paused', downloadedPages: completedCount, pagePaths })
        activeControllers.delete(gid)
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
        if (ctrl.paused || ctrl.cancelled) break
        try {
          const imgUrl = await resolveFullImageUrl(thumb.pageUrl, cookieHeader, {
            loadOriginal: settings.downloadOriginalByDefault,
            forceReload: attempt > 0,
          })
          downloaded = await nativeOfflineFiles.download(
            imgUrl,
            relPath,
            getCookieHeaderForUrl(imgUrl, cookieHeader),
          )
        } catch {
          downloaded = false
        }
      }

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
      activeControllers.delete(gid)
      return
    }
    if (ctrl.paused) {
      patchOfflineGallery(gid, { status: 'paused', downloadedPages: completedCount, pagePaths })
      activeControllers.delete(gid)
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
    if (!ctrl.cancelled) {
      patchOfflineGallery(gid, {
        status: 'error',
        error: e instanceof Error ? e.message : String(e),
      })
    }
  } finally {
    activeControllers.delete(gid)
  }
}

export function startOfflineDownload(detail: GalleryDetail, group?: string): void {
  const existing = getOfflineGallery(detail.gid)
  const targetGroup = group?.trim() || existing?.group || getStoreState().settings.defaultDownloadGroup || 'Default'

  const record: OfflineGalleryRecord = existing
    ? {
        ...existing,
        group: targetGroup,
        status: 'queued',
        error: undefined,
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
