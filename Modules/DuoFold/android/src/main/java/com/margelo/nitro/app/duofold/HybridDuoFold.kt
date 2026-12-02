package com.margelo.nitro.app.duofold

import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise

class HybridDuoFold : HybridDuoFoldSpec() {
  private val memoryStore = mutableMapOf<String, String>()

  override fun getMetrics(): ScreenMetrics =
    ScreenMetrics(width = 412.0, height = 915.0, scale = 3.0, hasVerticalBar = false, folds = emptyArray())

  override fun startObserving(onChange: Callback<(metrics: ScreenMetrics) -> Unit>) {
    onChange(getMetrics())
  }

  override fun stopObserving() {}

  override fun getStorage(key: String): String? = memoryStore[key]

  override fun setStorage(key: String, value: String) {
    memoryStore[key] = value
  }

  override fun removeStorage(key: String) {
    memoryStore.remove(key)
  }

  override fun dismissKeyboard() {}

  override fun getClipboard(): String? = null

  override fun setClipboard(text: String) {}

  override fun loginWithPassword(username: String, password: String): Promise<LoginCookieResult> =
    Promise.resolved(
      LoginCookieResult(
        success = false,
        ipbMemberId = null,
        ipbPassHash = null,
        igneous = null,
        sk = null,
        userName = null,
        error = "Not implemented on Android stub"
      )
    )

  override fun verifyCookiesOnline(
    ipbMemberId: String,
    ipbPassHash: String,
    igneous: String
  ): Promise<LoginCookieResult> =
    Promise.resolved(
      LoginCookieResult(
        success = false,
        ipbMemberId = null,
        ipbPassHash = null,
        igneous = null,
        sk = null,
        userName = null,
        error = "Not implemented on Android stub"
      )
    )

  override fun verifyCookiesViaWebView(
    ipbMemberId: String,
    ipbPassHash: String,
    igneous: String
  ): Promise<LoginCookieResult> =
    Promise.resolved(
      LoginCookieResult(
        success = false,
        ipbMemberId = null,
        ipbPassHash = null,
        igneous = null,
        sk = null,
        userName = null,
        error = "Not implemented on Android stub"
      )
    )

  override fun openWebLogin(): Promise<LoginCookieResult> =
    Promise.resolved(
      LoginCookieResult(
        success = false,
        ipbMemberId = null,
        ipbPassHash = null,
        igneous = null,
        sk = null,
        userName = null,
        error = "Not implemented on Android stub"
      )
    )

  override fun refreshIgneous(ipbMemberId: String, ipbPassHash: String): Promise<IgneousResult> =
    Promise.resolved(
      IgneousResult(success = false, igneous = null, error = "Not implemented on Android stub")
    )

  override fun clearWebCookies() {}

  override fun setKeepScreenAwake(enabled: Boolean) {}

  override fun setAppearanceMode(mode: String) {}

  override fun startScrollEndObserver(onNearBottom: Callback<() -> Unit>) {}

  override fun stopScrollEndObserver() {}

  override fun openUrl(url: String) {}

  override fun authenticateUser(reason: String): Promise<Boolean> = Promise.resolved(true)

  override fun setPrivacyBlurEnabled(enabled: Boolean) {}

  override fun saveImageToPhotos(imageUrl: String, cookieHeader: String): Promise<String> =
    Promise.resolved("Not implemented on Android stub")

  override fun shareItem(content: String, isLocalFile: Boolean) {}

  override fun pickImageBase64(): Promise<String?> = Promise.resolved(null)

  override fun downloadFile(url: String, relativePath: String, cookieHeader: String): Promise<Boolean> =
    Promise.resolved(false)

  override fun localFileExists(relativePath: String): Boolean = false

  override fun readLocalFileBase64(relativePath: String): Promise<String?> = Promise.resolved(null)

  override fun deleteLocalDirectory(relativePath: String) {}

  override fun getDownloadsSizeBytes(): Double = 0.0

  override fun startReaderPinchObserver(onScaleChange: Callback<(scale: Double) -> Unit>) {}

  override fun stopReaderPinchObserver() {}

  override fun startScrollDirectionObserver(onDirectionChange: Callback<(direction: String) -> Unit>) {}

  override fun stopScrollDirectionObserver() {}

  companion object : HybridDuoFoldSpec.Companion {
    override fun constructor() = HybridDuoFold()
  }
}
