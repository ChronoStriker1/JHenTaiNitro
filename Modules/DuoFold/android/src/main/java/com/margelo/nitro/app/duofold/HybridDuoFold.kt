package com.margelo.nitro.app.duofold

import android.util.Base64
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import java.net.HttpURLConnection
import java.net.URL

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

  override fun authenticateUser(reason: String): Promise<Boolean> = Promise.resolved(false)

  override fun setPrivacyBlurEnabled(enabled: Boolean) {}

  override fun saveImageToPhotos(imageUrl: String, cookieHeader: String, allowedOrigin: String): Promise<String> =
    Promise.resolved("Not implemented on Android stub")

  override fun shareItem(content: String, isLocalFile: Boolean) {}

  override fun pickImageBase64(): Promise<String?> = Promise.resolved(null)

  override fun downloadFile(url: String, relativePath: String, cookieHeader: String, allowedOrigin: String): Promise<Boolean> =
    Promise.resolved(false)

  override fun fetchScopedHttp(
    url: String,
    method: String,
    contentType: String,
    accept: String,
    bodyBase64: String,
    cookieHeader: String,
    allowedOrigin: String
  ): Promise<ScopedHttpResponse> = Promise.async {
    var currentUrl = URL(url)
    var currentMethod = if (method.isEmpty()) "GET" else method
    var currentBody = if (bodyBase64.isEmpty()) null else Base64.decode(bodyBase64, Base64.DEFAULT)
    var hops = 0
    while (true) {
      val conn = (currentUrl.openConnection() as HttpURLConnection).apply {
        instanceFollowRedirects = false
        requestMethod = currentMethod
        connectTimeout = 30000
        readTimeout = 30000
        setRequestProperty(
          "User-Agent",
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"
        )
        if (contentType.isNotEmpty() && currentBody != null) {
          setRequestProperty("Content-Type", contentType)
        }
        if (accept.isNotEmpty()) {
          setRequestProperty("Accept", accept)
        }
        if (cookieHeader.isNotEmpty() && allowsCookies(currentUrl, allowedOrigin)) {
          setRequestProperty("Cookie", cookieHeader)
        }
      }
      try {
        if (currentBody != null) {
          conn.doOutput = true
          conn.outputStream.use { it.write(currentBody) }
        }
        val status = conn.responseCode
        if (status in listOf(301, 302, 303, 307, 308) && hops < 10) {
          val location = conn.getHeaderField("Location")
          if (!location.isNullOrEmpty()) {
            currentUrl = URL(currentUrl, location)
            if (status == 303 || ((status == 301 || status == 302) && currentMethod == "POST")) {
              currentMethod = "GET"
              currentBody = null
            }
            hops += 1
            continue
          }
        }
        val stream = if (status in 200..399) conn.inputStream else conn.errorStream
        val bytes = stream?.use { it.readBytes() } ?: ByteArray(0)
        return@async ScopedHttpResponse(
          status = status.toDouble(),
          body = ArrayBuffer.copy(bytes)
        )
      } finally {
        conn.disconnect()
      }
    }
    throw IllegalStateException("Unreachable")
  }

  private fun normalizedHttpsOrigin(url: URL): Pair<String, Int>? {
    if (!url.protocol.equals("https", ignoreCase = true)) return null
    val host = url.host?.lowercase() ?: return null
    if (host.isEmpty() || host.startsWith(".") || host.endsWith(".") || host.contains("..")) {
      return null
    }
    val port = if (url.port == -1) 443 else url.port
    return Pair(host, port)
  }

  private fun allowsCookies(url: URL, allowedOrigin: String): Boolean {
    val target = normalizedHttpsOrigin(url) ?: return false
    val host = target.first
    if (host == "e-hentai.org" ||
      host.endsWith(".e-hentai.org") ||
      host == "exhentai.org" ||
      host.endsWith(".exhentai.org")
    ) {
      return true
    }
    val trimmed = allowedOrigin.trim()
    if (trimmed.isNotEmpty()) {
      try {
        val custom = normalizedHttpsOrigin(URL(trimmed))
        if (custom != null && target == custom) {
          return true
        }
      } catch (_: Exception) {
        return false
      }
    }
    return false
  }

  override fun localFileExists(relativePath: String): Boolean = false

  override fun readLocalFileBase64(relativePath: String): Promise<String?> = Promise.resolved(null)

  override fun deleteLocalDirectory(relativePath: String) {}

  override fun getDownloadsSizeBytes(): Double = 0.0

  override fun startReaderPinchObserver(onScaleChange: Callback<(scale: Double) -> Unit>) {}

  override fun stopReaderPinchObserver() {}

  override fun startScrollDirectionObserver(onDirectionChange: Callback<(direction: String) -> Unit>) {}

  override fun stopScrollDirectionObserver() {}

  override fun scrollPrimaryScrollViewToY(y: Double, animated: Boolean) {}

  override fun startScrollOffsetObserver(onOffsetY: Callback<(y: Double) -> Unit>) {}

  override fun stopScrollOffsetObserver() {}

  companion object : HybridDuoFoldSpec.Companion {
    override fun constructor() = HybridDuoFold()
  }
}
