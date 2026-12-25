import { mock } from 'bun:test'

export interface NativeMockHandlers {
  getStorage?: (key: string) => string | undefined
  setStorage?: (key: string, value: string) => void
  removeStorage?: (key: string) => void
  localFileExists?: (relPath: string) => boolean
  downloadFile?: (
    url: string,
    relativePath: string,
    cookieHeader: string,
    allowedOrigin: string,
  ) => Promise<boolean>
  deleteLocalDirectory?: (relPath: string) => void
  getDownloadsSizeBytes?: () => number
  saveImageToPhotos?: (
    imageUrl: string,
    cookieHeader: string,
    allowedOrigin: string,
  ) => Promise<string>
  fetchScopedHttp?: (
    url: string,
    method: string,
    contentType: string,
    accept: string,
    bodyBase64: string,
    cookieHeader: string,
    allowedOrigin: string,
  ) => Promise<{ status: number; body: ArrayBuffer }>
  startScrollDirectionObserver?: (cb: (dir: string) => void) => void
  stopScrollDirectionObserver?: () => void
  startScrollEndObserver?: (cb: () => void) => void
  stopScrollEndObserver?: () => void
  wrapArrayBufferAsNativeImage?: boolean
}

let handlers: NativeMockHandlers = {}

export function setNativeMockHandlers(next: NativeMockHandlers): void {
  handlers = next
}

export function resetNativeMockHandlers(): void {
  handlers = {}
}

function emptyBuffer(): ArrayBuffer {
  return new Uint8Array(0).buffer
}

mock.module('app-duofold', () => ({
  DuoFold: class {
    getMetrics() {
      return { width: 400, height: 800, scale: 3, hasVerticalBar: false, folds: [] }
    }
    getStorage(key: string) {
      return handlers.getStorage ? handlers.getStorage(key) : undefined
    }
    setStorage(key: string, value: string) {
      handlers.setStorage?.(key, value)
    }
    removeStorage(key: string) {
      handlers.removeStorage?.(key)
    }
    setAppearanceMode() {}
    setPrivacyBlurEnabled() {}
    localFileExists(relPath: string) {
      return handlers.localFileExists ? handlers.localFileExists(relPath) : false
    }
    downloadFile(url: string, relativePath: string, cookieHeader: string, allowedOrigin: string) {
      return handlers.downloadFile
        ? handlers.downloadFile(url, relativePath, cookieHeader, allowedOrigin)
        : Promise.resolve(true)
    }
    deleteLocalDirectory(relPath: string) {
      handlers.deleteLocalDirectory?.(relPath)
    }
    getDownloadsSizeBytes() {
      return handlers.getDownloadsSizeBytes ? handlers.getDownloadsSizeBytes() : 0
    }
    saveImageToPhotos(imageUrl: string, cookieHeader: string, allowedOrigin: string) {
      return handlers.saveImageToPhotos
        ? handlers.saveImageToPhotos(imageUrl, cookieHeader, allowedOrigin)
        : Promise.resolve('Saved to Photos')
    }
    fetchScopedHttp(
      url: string,
      method: string,
      contentType: string,
      accept: string,
      bodyBase64: string,
      cookieHeader: string,
      allowedOrigin: string,
    ) {
      return handlers.fetchScopedHttp
        ? handlers.fetchScopedHttp(
            url,
            method,
            contentType,
            accept,
            bodyBase64,
            cookieHeader,
            allowedOrigin,
          )
        : Promise.resolve({ status: 200, body: emptyBuffer() })
    }
    startScrollDirectionObserver(cb: (dir: string) => void) {
      handlers.startScrollDirectionObserver?.(cb)
    }
    stopScrollDirectionObserver() {
      handlers.stopScrollDirectionObserver?.()
    }
    startScrollEndObserver(cb: () => void) {
      handlers.startScrollEndObserver?.(cb)
    }
    stopScrollEndObserver() {
      handlers.stopScrollEndObserver?.()
    }
  },
}))

mock.module('nitro-ui-renderer/hybrids', () => ({
  ImageLoader: class {
    fn: () => Promise<any>
    constructor(fn: () => Promise<any>) {
      this.fn = fn
    }
    async loadImage() {
      const res = await this.fn()
      if (handlers.wrapArrayBufferAsNativeImage && res instanceof ArrayBuffer) {
        return {
          width: 2000,
          height: 150,
          cropAsync: async (x0: number, y0: number, x1: number, y1: number) => ({
            x0,
            y0,
            x1,
            y1,
          }),
        }
      }
      return res
    }
  },
}))
