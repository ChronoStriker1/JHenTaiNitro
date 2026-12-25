import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/DuoFold'

export interface FoldRect {
  left: number
  top: number
  width: number
  height: number
}

export interface ScreenMetrics {
  width: number
  height: number
  scale: number
  hasVerticalBar: boolean
  folds: FoldRect[]
}

export interface LoginCookieResult {
  success: boolean
  ipbMemberId?: string
  ipbPassHash?: string
  igneous?: string
  sk?: string
  userName?: string
  error?: string
}

export interface IgneousResult {
  success: boolean
  igneous?: string
  error?: string
}

export interface ScopedHttpResponse {
  status: number
  body: ArrayBuffer
}

@iOS({ language: 'swift', implementation: { className: 'HybridDuoFold' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridDuoFold' } })
export declare class DuoFold extends HybridObject {
  public constructor()
  getMetrics(): ScreenMetrics
  startObserving(onChange: (metrics: ScreenMetrics) => void): void
  stopObserving(): void
  getStorage(key: string): string | undefined
  setStorage(key: string, value: string): void
  removeStorage(key: string): void
  dismissKeyboard(): void
  getClipboard(): string | undefined
  setClipboard(text: string): void
  loginWithPassword(username: string, password: string): Promise<LoginCookieResult>
  verifyCookiesOnline(ipbMemberId: string, ipbPassHash: string, igneous: string): Promise<LoginCookieResult>
  verifyCookiesViaWebView(ipbMemberId: string, ipbPassHash: string, igneous: string): Promise<LoginCookieResult>
  openWebLogin(): Promise<LoginCookieResult>
  refreshIgneous(ipbMemberId: string, ipbPassHash: string): Promise<IgneousResult>
  clearWebCookies(): void
  setKeepScreenAwake(enabled: boolean): void
  setAppearanceMode(mode: string): void
  startScrollEndObserver(onNearBottom: () => void): void
  stopScrollEndObserver(): void
  openUrl(url: string): void
  authenticateUser(reason: string): Promise<boolean>
  setPrivacyBlurEnabled(enabled: boolean): void
  saveImageToPhotos(imageUrl: string, cookieHeader: string, allowedOrigin: string): Promise<string>
  shareItem(content: string, isLocalFile: boolean): void
  pickImageBase64(): Promise<string | undefined>
  downloadFile(url: string, relativePath: string, cookieHeader: string, allowedOrigin: string): Promise<boolean>
  fetchScopedHttp(
    url: string,
    method: string,
    contentType: string,
    accept: string,
    bodyBase64: string,
    cookieHeader: string,
    allowedOrigin: string,
  ): Promise<ScopedHttpResponse>
  localFileExists(relativePath: string): boolean
  readLocalFileBase64(relativePath: string): Promise<string | undefined>
  deleteLocalDirectory(relativePath: string): void
  getDownloadsSizeBytes(): number
  startReaderPinchObserver(onScaleChange: (scale: number) => void): void
  stopReaderPinchObserver(): void
  startScrollDirectionObserver(onDirectionChange: (direction: string) => void): void
  stopScrollDirectionObserver(): void
  scrollPrimaryScrollViewToY(y: number, animated: boolean): void
  startScrollOffsetObserver(onOffsetY: (y: number) => void): void
  stopScrollOffsetObserver(): void
}
