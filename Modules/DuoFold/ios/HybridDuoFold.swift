import Foundation
import LocalAuthentication
import Photos
import PhotosUI
import UIKit
import WebKit
internal import NitroModules

final class HybridDuoFold: HybridDuoFoldSpec {
  private var tracker: DuoDivisionTrackerView?
  private var keyboardHelper: DuoKeyboardDismissHelper?
  private var privacyBlurHelper: DuoPrivacyBlurHelper?
  private var pinchHelper: DuoReaderPinchHelper?
  private var activePicker: DuoPhotoPickerCoordinator?
  private var callback: (any Callback<ScreenMetrics, Void>)?
  private var scrollEndCallback: (any Callback<(), Void>)?
  private var scrollPollTimer: Timer?
  private weak var scrollEndController: UIViewController?
  private weak var scrollEndScrollView: UIScrollView?
  private var lastScrollTriggerTime: TimeInterval = 0
  private var scrollDirCallback: (any Callback<String, Void>)?
  private var scrollDirTimer: Timer?
  private var scrollDirLastViewId: ObjectIdentifier?
  private var scrollDirAnchorY: CGFloat = 0
  private var scrollDirLastY: CGFloat = 0
  private var scrollDirState: String = "top"
  private var scrollOffsetCallback: (any Callback<Double, Void>)?
  private var scrollOffsetTimer: Timer?
  private weak var scrollOffsetController: UIViewController?
  private weak var scrollOffsetScrollView: UIScrollView?
  private var scrollOffsetLastY: CGFloat = -1
  private var scrollRequestGen: Int = 0
  private var appearanceMode: String = "system"
  private let defaults = UserDefaults.standard
  private let prefix = "jhentai_nitro_"

  func getMetrics() throws -> ScreenMetrics {
    if Thread.isMainThread {
      return MainActor.assumeIsolated {
        self.installKeyboardHelperIfNeeded()
        return self.readCurrentMetrics()
      }
    }
    return DispatchQueue.main.sync {
      MainActor.assumeIsolated {
        self.installKeyboardHelperIfNeeded()
        return self.readCurrentMetrics()
      }
    }
  }

  func startObserving(onChange: any Callback<ScreenMetrics, Void>) throws {
    self.callback = onChange
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.installTrackerIfNeeded()
      self.installKeyboardHelperIfNeeded()
      let current = self.readCurrentMetrics()
      try? self.callback?.callSync(current)
    }
  }

  func stopObserving() throws {
    self.callback = nil
    DispatchQueue.main.async { [weak self] in
      self?.tracker?.removeFromSuperview()
      self?.tracker = nil
    }
  }

  func getStorage(key: String) throws -> String? {
    return defaults.string(forKey: prefix + key)
  }

  func setStorage(key: String, value: String) throws {
    defaults.set(value, forKey: prefix + key)
  }

  func removeStorage(key: String) throws {
    defaults.removeObject(forKey: prefix + key)
  }

  func dismissKeyboard() throws {
    DispatchQueue.main.async { [weak self] in
      self?.activeWindow()?.endEditing(true)
    }
  }

  func getClipboard() throws -> String? {
    if Thread.isMainThread {
      return UIPasteboard.general.string
    }
    return DispatchQueue.main.sync {
      UIPasteboard.general.string
    }
  }

  func setClipboard(text: String) throws {
    DispatchQueue.main.async {
      UIPasteboard.general.string = text
    }
  }

  func loginWithPassword(username: String, password: String) throws -> any Promise<LoginCookieResult> {
    return .async {
      await EHAuthService.loginWithPassword(username: username, password: password)
    }
  }

  func verifyCookiesOnline(ipbMemberId: String, ipbPassHash: String, igneous: String) throws -> any Promise<LoginCookieResult> {
    return .async {
      await EHAuthService.verifyCookiesOnline(
        ipbMemberId: ipbMemberId,
        ipbPassHash: ipbPassHash,
        igneous: igneous
      )
    }
  }

  func verifyCookiesViaWebView(ipbMemberId: String, ipbPassHash: String, igneous: String) throws -> any Promise<LoginCookieResult> {
    return .async { [weak self] in
      await self?.presentWebAuth(
        mode: .verifyCookies(ipbMemberId: ipbMemberId, ipbPassHash: ipbPassHash, igneous: igneous)
      ) ?? LoginCookieResult(
        success: false,
        ipbMemberId: nil,
        ipbPassHash: nil,
        igneous: nil,
        sk: nil,
        userName: nil,
        error: "Unable to present WebView"
      )
    }
  }

  func openWebLogin() throws -> any Promise<LoginCookieResult> {
    return .async { [weak self] in
      await self?.presentWebAuth(mode: .webLogin) ?? LoginCookieResult(
        success: false,
        ipbMemberId: nil,
        ipbPassHash: nil,
        igneous: nil,
        sk: nil,
        userName: nil,
        error: "Unable to present WebView"
      )
    }
  }

  func refreshIgneous(ipbMemberId: String, ipbPassHash: String) throws -> any Promise<IgneousResult> {
    return .async {
      await EHAuthService.refreshIgneous(ipbMemberId: ipbMemberId, ipbPassHash: ipbPassHash)
    }
  }

  func clearWebCookies() throws {
    DispatchQueue.main.async {
      EHAuthService.clearAllWebCookies()
    }
  }

  func setKeepScreenAwake(enabled: Bool) throws {
    DispatchQueue.main.async {
      UIApplication.shared.isIdleTimerDisabled = enabled
    }
  }

  func setAppearanceMode(mode: String) throws {
    self.appearanceMode = mode
    DispatchQueue.main.async { [weak self] in
      guard let self, let window = self.activeWindow() else { return }
      switch mode {
      case "light":
        window.overrideUserInterfaceStyle = .light
      case "dark":
        window.overrideUserInterfaceStyle = .dark
      default:
        window.overrideUserInterfaceStyle = .unspecified
      }
    }
  }

  func startScrollEndObserver(onNearBottom: any Callback<(), Void>) throws {
    self.scrollEndCallback = onNearBottom
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.scrollPollTimer?.invalidate()
      let topVC = self.activeWindow().flatMap { self.activeVisibleViewController(in: $0) }
      if let vc = topVC, !vc.isBeingDismissed, !vc.isMovingFromParent {
        self.scrollEndController = vc
        self.scrollEndScrollView = self.primaryVerticalScrollView(in: vc.view)
      } else {
        self.scrollEndController = nil
        self.scrollEndScrollView = nil
      }
      let timer = Timer(timeInterval: 0.25, repeats: true) { [weak self] _ in
        MainActor.assumeIsolated {
          self?.checkScrollNearBottom()
        }
      }
      RunLoop.main.add(timer, forMode: .common)
      self.scrollPollTimer = timer
    }
  }

  func stopScrollEndObserver() throws {
    self.scrollEndCallback = nil
    DispatchQueue.main.async { [weak self] in
      self?.scrollPollTimer?.invalidate()
      self?.scrollPollTimer = nil
      self?.scrollEndController = nil
      self?.scrollEndScrollView = nil
    }
  }

  func openUrl(url: String) throws {
    guard let parsed = URL(string: url) else { return }
    DispatchQueue.main.async {
      UIApplication.shared.open(parsed, options: [:], completionHandler: nil)
    }
  }

  func authenticateUser(reason: String) throws -> any Promise<Bool> {
    return .async {
      let context = LAContext()
      var error: NSError?
      let policy: LAPolicy = context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error)
        ? .deviceOwnerAuthentication
        : .deviceOwnerAuthenticationWithBiometrics
      guard context.canEvaluatePolicy(policy, error: &error) else {
        // Simulator or device without passcode/biometrics set up: allow unlock rather than locking user out
        return true
      }
      return await withCheckedContinuation { continuation in
        context.evaluatePolicy(policy, localizedReason: reason) { success, _ in
          continuation.resume(returning: success)
        }
      }
    }
  }

  func setPrivacyBlurEnabled(enabled: Bool) throws {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      if self.privacyBlurHelper == nil {
        self.privacyBlurHelper = DuoPrivacyBlurHelper(windowProvider: { [weak self] in
          self?.activeWindow()
        })
      }
      self.privacyBlurHelper?.setEnabled(enabled)
    }
  }

  func saveImageToPhotos(imageUrl: String, cookieHeader: String, allowedOrigin: String) throws -> any Promise<String> {
    return .async {
      do {
        let data: Data
        if imageUrl.hasPrefix("local://") {
          let rel = String(imageUrl.dropFirst("local://".count))
          guard let localData = DuoOfflineFileStore.readData(relativePath: rel) else {
            return "Error: Local image file not found."
          }
          data = localData
        } else {
          guard let parsed = URL(string: imageUrl) else {
            return "Error: Invalid image URL."
          }
          let (fetched, response) = try await EHCookiePolicy.fetchData(
            url: parsed,
            cookieHeader: cookieHeader,
            allowedOrigin: allowedOrigin.isEmpty ? nil : allowedOrigin
          )
          if let http = response as? HTTPURLResponse, http.statusCode >= 400 {
            return "Error: Failed to download image (HTTP \(http.statusCode))."
          }
          data = fetched
        }
        guard let image = UIImage(data: data) else {
          return "Error: Could not decode image."
        }
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else {
          return "Error: Photos permission denied. Enable Photos access in iOS Settings."
        }
        do {
          try await PHPhotoLibrary.shared().performChanges {
            let request = PHAssetCreationRequest.forAsset()
            request.addResource(with: .photo, data: data, options: nil)
          }
        } catch {
          try await PHPhotoLibrary.shared().performChanges {
            PHAssetChangeRequest.creationRequestForAsset(from: image)
          }
        }
        return "Saved to Photos"
      } catch {
        return "Error: \(error.localizedDescription)"
      }
    }
  }

  func shareItem(content: String, isLocalFile: Bool) throws {
    DispatchQueue.main.async { [weak self] in
      guard let self, let presenter = self.topViewController() else { return }
      var items: [Any] = []
      if isLocalFile {
        let rel = content.hasPrefix("local://") ? String(content.dropFirst("local://".count)) : content
        if let fileUrl = DuoOfflineFileStore.fileUrlIfExists(relativePath: rel) {
          if let data = try? Data(contentsOf: fileUrl), let img = UIImage(data: data) {
            items.append(img)
          } else {
            items.append(fileUrl)
          }
        }
      } else if let url = URL(string: content), content.hasPrefix("http") {
        items.append(url)
      } else {
        items.append(content)
      }
      if items.isEmpty { return }
      let vc = UIActivityViewController(activityItems: items, applicationActivities: nil)
      if let pop = vc.popoverPresentationController {
        pop.sourceView = presenter.view
        pop.sourceRect = CGRect(
          x: presenter.view.bounds.midX,
          y: presenter.view.bounds.midY,
          width: 1,
          height: 1
        )
        pop.permittedArrowDirections = []
      }
      presenter.present(vc, animated: true)
    }
  }

  func pickImageBase64() throws -> any Promise<String?> {
    return .async { [weak self] in
      guard let self else { return nil }
      return await self.presentPhotoPickerBase64()
    }
  }

  @MainActor
  private func presentPhotoPickerBase64() async -> String? {
    activeWindow()?.endEditing(true)
    guard let presenter = topViewController() else { return nil }
    return await withCheckedContinuation { continuation in
      let coord = DuoPhotoPickerCoordinator { [weak self] base64 in
        self?.activePicker = nil
        continuation.resume(returning: base64)
      }
      self.activePicker = coord
      var config = PHPickerConfiguration(photoLibrary: .shared())
      config.filter = .images
      config.selectionLimit = 1
      let picker = PHPickerViewController(configuration: config)
      picker.delegate = coord
      presenter.present(picker, animated: true)
    }
  }

  func downloadFile(url: String, relativePath: String, cookieHeader: String, allowedOrigin: String) throws -> any Promise<Bool> {
    return .async {
      return await DuoOfflineFileStore.download(
        url: url,
        relativePath: relativePath,
        cookieHeader: cookieHeader,
        allowedOrigin: allowedOrigin
      )
    }
  }

  func fetchScopedHttp(
    url: String,
    method: String,
    contentType: String,
    accept: String,
    bodyBase64: String,
    cookieHeader: String,
    allowedOrigin: String
  ) throws -> any Promise<ScopedHttpResponse> {
    return .async {
      guard let parsed = URL(string: url) else {
        throw URLError(.badURL)
      }
      let result = try await EHCookiePolicy.fetchScopedHttp(
        url: parsed,
        method: method,
        contentType: contentType,
        accept: accept,
        bodyBase64: bodyBase64,
        cookieHeader: cookieHeader,
        allowedOrigin: allowedOrigin
      )
      let buffer = try ArrayBuffer.copy(data: result.data)
      return ScopedHttpResponse(
        status: Double(result.status),
        body: buffer
      )
    }
  }

  func localFileExists(relativePath: String) throws -> Bool {
    return DuoOfflineFileStore.exists(relativePath: relativePath)
  }

  func readLocalFileBase64(relativePath: String) throws -> any Promise<String?> {
    return .async {
      guard let data = DuoOfflineFileStore.readData(relativePath: relativePath) else {
        return nil
      }
      return data.base64EncodedString()
    }
  }

  func deleteLocalDirectory(relativePath: String) throws {
    DuoOfflineFileStore.deleteDirectory(relativePath: relativePath)
  }

  func getDownloadsSizeBytes() throws -> Double {
    return Double(DuoOfflineFileStore.totalSizeBytes())
  }

  func startReaderPinchObserver(onScaleChange: any Callback<Double, Void>) throws {
    DispatchQueue.main.async { [weak self] in
      guard let self, let window = self.activeWindow() else { return }
      self.pinchHelper?.detach()
      let helper = DuoReaderPinchHelper(onScaleChange: { scale in
        try? onScaleChange.callSync(scale)
      })
      helper.attach(to: window)
      self.pinchHelper = helper
    }
  }

  func stopReaderPinchObserver() throws {
    DispatchQueue.main.async { [weak self] in
      self?.pinchHelper?.detach()
      self?.pinchHelper = nil
    }
  }

  func startScrollDirectionObserver(onDirectionChange: any Callback<String, Void>) throws {
    self.scrollDirCallback = onDirectionChange
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.scrollDirTimer?.invalidate()
      self.scrollDirLastViewId = nil
      self.scrollDirState = "top"
      let timer = Timer(timeInterval: 0.06, repeats: true) { [weak self] _ in
        MainActor.assumeIsolated {
          self?.pollScrollDirection()
        }
      }
      RunLoop.main.add(timer, forMode: .common)
      self.scrollDirTimer = timer
    }
  }

  func stopScrollDirectionObserver() throws {
    self.scrollDirCallback = nil
    DispatchQueue.main.async { [weak self] in
      self?.scrollDirTimer?.invalidate()
      self?.scrollDirTimer = nil
      self?.scrollDirLastViewId = nil
    }
  }

  func scrollPrimaryScrollViewToY(y: Double, animated: Bool) throws {
    let targetY = max(0, CGFloat(y))
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.scrollRequestGen += 1
      let gen = self.scrollRequestGen
      self.applyScrollToY(targetY, animated: animated, attemptsLeft: 8, generation: gen)
    }
  }

  @MainActor
  private func applyScrollToY(_ targetY: CGFloat, animated: Bool, attemptsLeft: Int, generation: Int) {
    guard generation == scrollRequestGen else { return }
    guard let window = activeWindow(),
          let topVC = activeVisibleViewController(in: window),
          let sv = primaryVerticalScrollView(in: topVC.view) else {
      if attemptsLeft > 0 {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.04) { [weak self] in
          self?.applyScrollToY(targetY, animated: animated, attemptsLeft: attemptsLeft - 1, generation: generation)
        }
      }
      return
    }
    let minOffset = -sv.adjustedContentInset.top
    let maxOffset = max(minOffset, sv.contentSize.height - sv.bounds.height + sv.adjustedContentInset.bottom)
    let wanted = max(minOffset, targetY - sv.adjustedContentInset.top)
    let clamped = min(maxOffset, wanted)
    sv.setContentOffset(CGPoint(x: sv.contentOffset.x, y: clamped), animated: animated)
    if (maxOffset <= minOffset + 1 || wanted > maxOffset + 1) && attemptsLeft > 0 {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.04) { [weak self] in
        self?.applyScrollToY(targetY, animated: animated, attemptsLeft: attemptsLeft - 1, generation: generation)
      }
    }
  }

  func startScrollOffsetObserver(onOffsetY: any Callback<Double, Void>) throws {
    self.scrollOffsetCallback = onOffsetY
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.scrollOffsetTimer?.invalidate()
      self.scrollOffsetLastY = -1
      let topVC = self.activeWindow().flatMap { self.activeVisibleViewController(in: $0) }
      if let vc = topVC, !vc.isBeingDismissed, !vc.isMovingFromParent {
        self.scrollOffsetController = vc
        self.scrollOffsetScrollView = self.primaryVerticalScrollView(in: vc.view)
      } else {
        self.scrollOffsetController = nil
        self.scrollOffsetScrollView = nil
      }
      let timer = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in
        MainActor.assumeIsolated {
          self?.pollScrollOffset()
        }
      }
      RunLoop.main.add(timer, forMode: .common)
      self.scrollOffsetTimer = timer
    }
  }

  func stopScrollOffsetObserver() throws {
    self.scrollOffsetCallback = nil
    DispatchQueue.main.async { [weak self] in
      self?.scrollOffsetTimer?.invalidate()
      self?.scrollOffsetTimer = nil
      self?.scrollOffsetController = nil
      self?.scrollOffsetScrollView = nil
      self?.scrollOffsetLastY = -1
    }
  }

  @MainActor
  private func pollScrollOffset() {
    guard let callback = scrollOffsetCallback, let window = activeWindow() else { return }
    guard let topVC = activeVisibleViewController(in: window) else { return }
    if scrollOffsetController == nil {
      scrollOffsetController = topVC
    }
    guard let boundVC = scrollOffsetController, topVC === boundVC else { return }
    let targetSV: UIScrollView?
    if let boundSV = scrollOffsetScrollView,
       boundSV.window === window,
       boundSV.isDescendant(of: boundVC.view) {
      targetSV = boundSV
    } else {
      let resolved = primaryVerticalScrollView(in: boundVC.view)
      scrollOffsetScrollView = resolved
      targetSV = resolved
    }
    guard let sv = targetSV, isEffectivelyVisible(sv, in: window) else { return }
    let y = max(0, sv.contentOffset.y + sv.adjustedContentInset.top)
    if scrollOffsetLastY < 0 || abs(y - scrollOffsetLastY) >= 2 {
      scrollOffsetLastY = y
      try? callback.callSync(Double(y))
    }
  }

  @MainActor
  private func pollScrollDirection() {
    guard let callback = scrollDirCallback, let window = activeWindow() else { return }
    guard let topVC = activeVisibleViewController(in: window),
          let sv = primaryVerticalScrollView(in: topVC.view) else { return }

    let viewId = ObjectIdentifier(sv)
    let y = sv.contentOffset.y + sv.adjustedContentInset.top
    let visibleH = sv.bounds.height
    let maxOffsetY = max(0, sv.contentSize.height - visibleH + sv.adjustedContentInset.top + sv.adjustedContentInset.bottom)

    if scrollDirLastViewId != viewId {
      scrollDirLastViewId = viewId
      scrollDirAnchorY = y
      scrollDirLastY = y
      if scrollDirState != "top" && y <= 16 {
        scrollDirState = "top"
        try? callback.callSync("top")
      }
      return
    }

    let delta = y - scrollDirLastY
    scrollDirLastY = y

    // Always show near the very top
    if y <= 14 {
      scrollDirAnchorY = y
      if scrollDirState != "top" {
        scrollDirState = "top"
        try? callback.callSync("top")
      }
      return
    }

    // Ignore bottom rubber-band bounce so bouncing at bottom doesn't flash the search bar
    if y > maxOffsetY + 4 {
      return
    }

    if delta > 0.5 {
      // Scrolling down
      if scrollDirState == "down" {
        scrollDirAnchorY = max(scrollDirAnchorY, y)
      } else if y > 44 && (y - scrollDirAnchorY) >= 24 {
        scrollDirState = "down"
        scrollDirAnchorY = y
        try? callback.callSync("down")
      }
    } else if delta < -0.5 {
      // Scrolling up
      if scrollDirState == "up" {
        scrollDirAnchorY = min(scrollDirAnchorY, y)
      } else if (scrollDirAnchorY - y) >= 14 {
        scrollDirState = "up"
        scrollDirAnchorY = y
        try? callback.callSync("up")
      }
    }
  }

  @MainActor
  private func primaryVerticalScrollView(in root: UIView) -> UIScrollView? {
    var best: UIScrollView?
    var bestArea: CGFloat = 0

    func visit(_ view: UIView) {
      if view.isHidden || view.alpha < 0.01 { return }
      if view is WKWebView { return }
      if let sv = view as? UIScrollView {
        let w = sv.bounds.width
        let h = sv.bounds.height
        if w > 180 && h > 220 && sv.contentSize.height > h + 40 {
          let area = w * h
          if area > bestArea {
            bestArea = area
            best = sv
          }
        }
      }
      for sub in view.subviews {
        visit(sub)
      }
    }

    visit(root)
    return best
  }

  @MainActor
  private func activeVisibleViewController(in window: UIWindow) -> UIViewController? {
    guard var current = window.rootViewController else { return nil }
    while true {
      if let presented = current.presentedViewController, !presented.isBeingDismissed {
        current = presented
      } else if let nav = current as? UINavigationController, let visible = nav.visibleViewController {
        current = visible
      } else if let tab = current as? UITabBarController, let selected = tab.selectedViewController {
        current = selected
      } else if let childContainer = current.children.last(where: {
        ($0 is UINavigationController || $0 is UITabBarController) &&
        $0.viewIfLoaded?.window === window &&
        !($0.viewIfLoaded?.isHidden ?? true) &&
        ($0.viewIfLoaded?.alpha ?? 0) >= 0.01
      }) {
        current = childContainer
      } else {
        break
      }
    }
    return current
  }

  @MainActor
  private func isEffectivelyVisible(_ view: UIView, in window: UIWindow) -> Bool {
    guard view.window === window else { return false }
    var current: UIView? = view
    while let v = current {
      if v.isHidden || v.alpha < 0.01 { return false }
      if v === window { return true }
      current = v.superview
    }
    return false
  }

  @MainActor
  private func checkScrollNearBottom() {
    guard let callback = scrollEndCallback, let window = activeWindow() else { return }
    let now = Date().timeIntervalSince1970
    if now - lastScrollTriggerTime < 0.8 { return }
    guard let topVC = activeVisibleViewController(in: window) else { return }
    if scrollEndController == nil {
      scrollEndController = topVC
    }
    guard let boundVC = scrollEndController, topVC === boundVC else { return }
    let targetScrollView: UIScrollView?
    if let boundSV = scrollEndScrollView,
       boundSV.window === window,
       boundSV.isDescendant(of: boundVC.view) {
      targetScrollView = boundSV
    } else {
      let resolved = primaryVerticalScrollView(in: boundVC.view)
      scrollEndScrollView = resolved
      targetScrollView = resolved
    }
    guard let sv = targetScrollView else { return }
    if isScrollViewNearBottom(sv, in: window, threshold: 700) {
      lastScrollTriggerTime = now
      try? callback.callSync()
    }
  }

  @MainActor
  private func isScrollViewNearBottom(_ sv: UIScrollView, in window: UIWindow, threshold: CGFloat) -> Bool {
    if !isEffectivelyVisible(sv, in: window) { return false }
    let visibleHeight = sv.bounds.height
    let contentHeight = sv.contentSize.height
    if visibleHeight > 200 && contentHeight > visibleHeight + 100 {
      let bottomEdge = sv.contentOffset.y + visibleHeight
      if bottomEdge >= contentHeight - threshold {
        return true
      }
    }
    return false
  }

  @MainActor
  private func presentWebAuth(mode: EHWebAuthMode) async -> LoginCookieResult {
    activeWindow()?.endEditing(true)
    guard let presenter = topViewController() else {
      return LoginCookieResult(
        success: false,
        ipbMemberId: nil,
        ipbPassHash: nil,
        igneous: nil,
        sk: nil,
        userName: nil,
        error: "No active view controller available to present WebView."
      )
    }

    // Suspend window-level keyboard dismissal & responder interception while WKWebView is active
    // so iOS Password Manager / QuickType AutoFill behaves identically to Safari / native WebView.
    keyboardHelper?.isSuspended = true
    defer {
      keyboardHelper?.isSuspended = false
    }

    return await withCheckedContinuation { continuation in
      let vc = EHWebAuthViewController(mode: mode) { result in
        continuation.resume(returning: result)
      }
      let nav = UINavigationController(rootViewController: vc)
      nav.modalPresentationStyle = .fullScreen
      presenter.present(nav, animated: true)
    }
  }

  @MainActor
  private func activeWindow() -> UIWindow? {
    for scene in UIApplication.shared.connectedScenes {
      if let windowScene = scene as? UIWindowScene {
        if let key = windowScene.windows.first(where: { $0.isKeyWindow }) {
          return key
        }
        if let first = windowScene.windows.first {
          return first
        }
      }
    }
    return nil
  }

  @MainActor
  private func topViewController() -> UIViewController? {
    guard var top = activeWindow()?.rootViewController else { return nil }
    while let presented = top.presentedViewController {
      top = presented
    }
    return top
  }

  @MainActor
  private func installKeyboardHelperIfNeeded() {
    guard let window = activeWindow() else { return }
    if let existing = keyboardHelper, existing.window === window {
      return
    }
    keyboardHelper?.detach()
    let helper = DuoKeyboardDismissHelper(window: window)
    helper.attach()
    keyboardHelper = helper
  }

  @MainActor
  private func installTrackerIfNeeded() {
    guard let window = activeWindow() else { return }
    if let existing = tracker, existing.superview === window {
      return
    }
    tracker?.removeFromSuperview()
    let view = DuoDivisionTrackerView(frame: window.bounds)
    view.onLayout = { [weak self] in
      guard let self else { return }
      self.installKeyboardHelperIfNeeded()
      let metrics = self.readCurrentMetrics()
      try? self.callback?.callSync(metrics)
    }
    window.insertSubview(view, at: 0)
    self.tracker = view
  }

  @MainActor
  private func readCurrentMetrics() -> ScreenMetrics {
    guard let window = activeWindow() else {
      let bounds = UIScreen.main.bounds
      return ScreenMetrics(
        width: Double(bounds.width),
        height: Double(bounds.height),
        scale: Double(UIScreen.main.scale),
        hasVerticalBar: false,
        folds: []
      )
    }

    let bounds = window.bounds
    let insets = window.safeAreaInsets
    let hasVerticalBar = insets.top == 0 && ((insets.left == 0) != (insets.right == 0))
    var folds: [FoldRect] = []

    if #available(iOS 27.1, *) {
      let hostView = tracker ?? window
      folds = hostView.reservedRegions(kind: .division).map { region in
        FoldRect(
          left: Double(region.frame.minX),
          top: Double(region.frame.minY),
          width: Double(region.frame.width),
          height: Double(region.frame.height)
        )
      }
    }

    return ScreenMetrics(
      width: Double(bounds.width),
      height: Double(bounds.height),
      scale: Double(window.screen.scale),
      hasVerticalBar: hasVerticalBar,
      folds: folds
    )
  }
}

// MARK: - Fold Division Tracker

private final class DuoDivisionTrackerView: UIView {
  var onLayout: (() -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    autoresizingMask = [.flexibleWidth, .flexibleHeight]
    isUserInteractionEnabled = false
    backgroundColor = .clear
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    onLayout?()
  }

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    onLayout?()
  }
}

// MARK: - Global Keyboard Dismissal Helper

@MainActor
private final class DuoKeyboardDismissHelper: NSObject, UIGestureRecognizerDelegate {
  weak var window: UIWindow?
  var isSuspended = false
  private var tapGesture: UITapGestureRecognizer?
  private var keyboardObserver: NSObjectProtocol?
  private var textBeginObserver: NSObjectProtocol?

  init(window: UIWindow) {
    self.window = window
    super.init()
  }

  func attach() {
    guard let window else { return }
    let tap = UITapGestureRecognizer(target: self, action: #selector(handleBackgroundTap))
    tap.cancelsTouchesInView = false
    tap.delaysTouchesBegan = false
    tap.delaysTouchesEnded = false
    tap.delegate = self
    window.addGestureRecognizer(tap)
    self.tapGesture = tap

    keyboardObserver = NotificationCenter.default.addObserver(
      forName: UIResponder.keyboardWillShowNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated {
        self?.configureActiveKeyboardWidgets()
      }
    }

    textBeginObserver = NotificationCenter.default.addObserver(
      forName: UITextField.textDidBeginEditingNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated {
        self?.configureActiveKeyboardWidgets()
      }
    }
  }

  func detach() {
    if let tap = tapGesture {
      window?.removeGestureRecognizer(tap)
    }
    tapGesture = nil
    if let observer = keyboardObserver {
      NotificationCenter.default.removeObserver(observer)
    }
    keyboardObserver = nil
    if let observer = textBeginObserver {
      NotificationCenter.default.removeObserver(observer)
    }
    textBeginObserver = nil
  }

  @objc private func handleBackgroundTap() {
    guard !isSuspended else { return }
    window?.endEditing(true)
  }

  @objc private func handleDoneTapped() {
    window?.endEditing(true)
  }

  private func configureActiveKeyboardWidgets() {
    guard !isSuspended, let window else { return }
    configureHierarchy(in: window)
  }

  private func configureHierarchy(in root: UIView) {
    // Skip WKWebView internals so web forms keep their native Safari keyboard & AutoFill controls
    if root is WKWebView { return }

    if let scrollView = root as? UIScrollView, scrollView.keyboardDismissMode == .none {
      scrollView.keyboardDismissMode = .interactive
    }

    if let textField = root as? UITextField {
      configureNativeTextFieldTraits(textField)
    }

    if root.isFirstResponder {
      if let textField = root as? UITextField, textField.inputAccessoryView == nil {
        textField.inputAccessoryView = makeDoneToolbar()
        textField.reloadInputViews()
      } else if let textView = root as? UITextView, textView.inputAccessoryView == nil {
        textView.inputAccessoryView = makeDoneToolbar()
        textView.reloadInputViews()
      }
    }

    for child in root.subviews {
      configureHierarchy(in: child)
    }
  }

  private func configureNativeTextFieldTraits(_ textField: UITextField) {
    let placeholder = (textField.placeholder ?? "").lowercased()
    var changed = false
    if placeholder.contains("username") {
      if textField.textContentType != .username {
        textField.textContentType = .username
        changed = true
      }
      if textField.autocapitalizationType != .none {
        textField.autocapitalizationType = .none
        textField.autocorrectionType = .no
        changed = true
      }
    } else if placeholder == "password" {
      if textField.textContentType != .password {
        textField.textContentType = .password
        changed = true
      }
      if !textField.isSecureTextEntry {
        textField.isSecureTextEntry = true
        changed = true
      }
      if textField.autocapitalizationType != .none {
        textField.autocapitalizationType = .none
        textField.autocorrectionType = .no
        changed = true
      }
    } else if placeholder == "required" || placeholder == "optional (leave blank to retrieve automatically)" {
      if textField.autocapitalizationType != .none {
        textField.autocapitalizationType = .none
        textField.autocorrectionType = .no
        changed = true
      }
    }
    if changed && textField.isFirstResponder {
      textField.reloadInputViews()
    }
  }

  private func makeDoneToolbar() -> UIToolbar {
    let toolbar = UIToolbar(frame: CGRect(x: 0, y: 0, width: UIScreen.main.bounds.width, height: 44))
    toolbar.sizeToFit()
    let flex = UIBarButtonItem(barButtonSystemItem: .flexibleSpace, target: nil, action: nil)
    let done = UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(handleDoneTapped))
    toolbar.items = [flex, done]
    return toolbar
  }

  private func hasFocusedTextInput(in view: UIView) -> Bool {
    if view.isFirstResponder && (view is UITextField || view is UITextView || view is UITextInput) {
      return true
    }
    for sub in view.subviews {
      if hasFocusedTextInput(in: sub) {
        return true
      }
    }
    return false
  }

  private func isInsideTextOrWebView(_ view: UIView?) -> Bool {
    var current = view
    while let v = current {
      if v is UITextField || v is UITextView || v is UITextInput || v is WKWebView {
        return true
      }
      current = v.superview
    }
    return false
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    guard !isSuspended, let window else { return false }
    if !hasFocusedTextInput(in: window) {
      return false
    }
    if isInsideTextOrWebView(touch.view) {
      return false
    }
    return true
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    return true
  }
}

// MARK: - Native E-Hentai / ExHentai Auth & Cookie Retrieval

private final class CookieCapturingDelegate: NSObject, URLSessionTaskDelegate {
  var capturedCookies: [String: String] = [:]

  func collect(from response: URLResponse?) {
    guard let http = response as? HTTPURLResponse, let url = http.url else { return }
    var headers: [String: String] = [:]
    for (k, v) in http.allHeaderFields {
      if let ks = k as? String, let vs = v as? String {
        headers[ks] = vs
      }
    }
    let parsed = HTTPCookie.cookies(withResponseHeaderFields: headers, for: url)
    for cookie in parsed {
      capturedCookies[cookie.name] = cookie.value
    }
    // Also parse raw Set-Cookie manually as fallback
    for (k, v) in headers where k.lowercased() == "set-cookie" {
      for segment in v.components(separatedBy: ",") {
        let firstPart = segment.components(separatedBy: ";").first?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if let eq = firstPart.firstIndex(of: "=") {
          let name = String(firstPart[..<eq]).trimmingCharacters(in: .whitespaces)
          let value = String(firstPart[firstPart.index(after: eq)...]).trimmingCharacters(in: .whitespaces)
          if !name.isEmpty && !value.isEmpty {
            capturedCookies[name] = value
          }
        }
      }
    }
  }

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    collect(from: response)
    var nextRequest = request
    if !EHCookiePolicy.allowsCookies(for: nextRequest.url) {
      nextRequest.setValue(nil, forHTTPHeaderField: "Cookie")
    }
    completionHandler(nextRequest)
  }
}

private enum EHAuthService {
  private static let userAgent =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"

  static func isValidIgneous(_ value: String?) -> Bool {
    guard let v = value?.trimmingCharacters(in: .whitespacesAndNewlines), !v.isEmpty else {
      return false
    }
    let lower = v.lowercased()
    return lower != "null" && lower != "mystery" && lower != "deleted"
  }

  private static func performRequest(_ request: URLRequest) async throws -> (Data, HTTPURLResponse, [String: String]) {
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieAcceptPolicy = .never
    config.httpShouldSetCookies = false
    config.timeoutIntervalForRequest = 20
    let delegate = CookieCapturingDelegate()
    let session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }

    let (data, response) = try await session.data(for: request)
    delegate.collect(from: response)
    guard let http = response as? HTTPURLResponse else {
      throw URLError(.badServerResponse)
    }
    return (data, http, delegate.capturedCookies)
  }

  private static func formEncode(_ params: [(String, String)]) -> Data {
    var allowed = CharacterSet.alphanumerics
    allowed.insert(charactersIn: "-._*")
    let body = params.map { key, value in
      let k = key.addingPercentEncoding(withAllowedCharacters: allowed)?.replacingOccurrences(of: " ", with: "+") ?? key
      let v = value.addingPercentEncoding(withAllowedCharacters: allowed)?.replacingOccurrences(of: " ", with: "+") ?? value
      return "\(k)=\(v)"
    }.joined(separator: "&")
    return Data(body.utf8)
  }

  static func loginWithPassword(username: String, password: String) async -> LoginCookieResult {
    let trimmedUser = username.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmedUser.isEmpty || password.isEmpty {
      return LoginCookieResult(
        success: false,
        ipbMemberId: nil,
        ipbPassHash: nil,
        igneous: nil,
        sk: nil,
        userName: nil,
        error: "Username and password cannot be empty."
      )
    }

    guard let url = URL(string: "https://forums.e-hentai.org/index.php?act=Login&CODE=01") else {
      return LoginCookieResult(
        success: false,
        ipbMemberId: nil,
        ipbPassHash: nil,
        igneous: nil,
        sk: nil,
        userName: nil,
        error: "Invalid login URL."
      )
    }

    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
    req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
    req.setValue("https://forums.e-hentai.org/index.php?act=Login&CODE=00", forHTTPHeaderField: "Referer")
    req.httpBody = formEncode([
      ("referer", "https://forums.e-hentai.org/index.php?"),
      ("b", ""),
      ("bt", ""),
      ("UserName", trimmedUser),
      ("PassWord", password),
      ("CookieDate", "365"),
    ])

    do {
      let (data, _, cookies) = try await performRequest(req)
      let html = String(data: data, encoding: .utf8) ?? ""
      let memberId = cookies["ipb_member_id"]
      let passHash = cookies["ipb_pass_hash"]

      guard let memberId, !memberId.isEmpty, memberId != "0",
            let passHash, !passHash.isEmpty, passHash != "0" else {
        let errorMsg = parseForumLoginError(html: html)
        return LoginCookieResult(
          success: false,
          ipbMemberId: nil,
          ipbPassHash: nil,
          igneous: nil,
          sk: nil,
          userName: nil,
          error: errorMsg
        )
      }

      let sk = await fetchHomeSk(ipbMemberId: memberId, ipbPassHash: passHash)
      let fetchedName = await fetchForumUsername(ipbMemberId: memberId, ipbPassHash: passHash)
      let profileName = fetchedName ?? trimmedUser
      let igneousRes = await refreshIgneous(ipbMemberId: memberId, ipbPassHash: passHash)

      return LoginCookieResult(
        success: true,
        ipbMemberId: memberId,
        ipbPassHash: passHash,
        igneous: igneousRes.success ? igneousRes.igneous : nil,
        sk: sk,
        userName: profileName,
        error: nil
      )
    } catch {
      return LoginCookieResult(
        success: false,
        ipbMemberId: nil,
        ipbPassHash: nil,
        igneous: nil,
        sk: nil,
        userName: nil,
        error: error.localizedDescription
      )
    }
  }

  static func verifyCookiesOnline(ipbMemberId: String, ipbPassHash: String, igneous: String) async -> LoginCookieResult {
    let memberId = ipbMemberId.trimmingCharacters(in: .whitespacesAndNewlines)
    let passHash = ipbPassHash.trimmingCharacters(in: .whitespacesAndNewlines)
    let trimmedIgneous = igneous.trimmingCharacters(in: .whitespacesAndNewlines)

    if memberId.isEmpty || passHash.isEmpty {
      return LoginCookieResult(
        success: false,
        ipbMemberId: nil,
        ipbPassHash: nil,
        igneous: nil,
        sk: nil,
        userName: nil,
        error: "ipb_member_id and ipb_pass_hash are required."
      )
    }

    let sk = await fetchHomeSk(ipbMemberId: memberId, ipbPassHash: passHash)
    guard let userName = await fetchForumUsername(ipbMemberId: memberId, ipbPassHash: passHash) else {
      return LoginCookieResult(
        success: false,
        ipbMemberId: nil,
        ipbPassHash: nil,
        igneous: nil,
        sk: nil,
        userName: nil,
        error: "Invalid cookies — E-Hentai did not recognize this session. Try WebView-Assisted verification if Cloudflare blocked the request."
      )
    }

    var finalIgneous: String? = isValidIgneous(trimmedIgneous) ? trimmedIgneous : nil
    if finalIgneous == nil {
      let igneousRes = await refreshIgneous(ipbMemberId: memberId, ipbPassHash: passHash)
      if igneousRes.success {
        finalIgneous = igneousRes.igneous
      }
    }

    return LoginCookieResult(
      success: true,
      ipbMemberId: memberId,
      ipbPassHash: passHash,
      igneous: finalIgneous,
      sk: sk,
      userName: userName,
      error: nil
    )
  }

  static func refreshIgneous(ipbMemberId: String, ipbPassHash: String) async -> IgneousResult {
    let memberId = ipbMemberId.trimmingCharacters(in: .whitespacesAndNewlines)
    let passHash = ipbPassHash.trimmingCharacters(in: .whitespacesAndNewlines)
    if memberId.isEmpty || passHash.isEmpty {
      return IgneousResult(success: false, igneous: nil, error: "Sign in with ipb_member_id and ipb_pass_hash first.")
    }
    guard let url = URL(string: "https://exhentai.org/") else {
      return IgneousResult(success: false, igneous: nil, error: "Invalid ExHentai URL.")
    }

    var req = URLRequest(url: url)
    req.httpMethod = "GET"
    req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
    req.setValue("ipb_member_id=\(memberId); ipb_pass_hash=\(passHash)", forHTTPHeaderField: "Cookie")

    do {
      let (_, _, cookies) = try await performRequest(req)
      if let igneous = cookies["igneous"] {
        if isValidIgneous(igneous) {
          return IgneousResult(success: true, igneous: igneous, error: nil)
        }
        return IgneousResult(
          success: false,
          igneous: nil,
          error: "Sad panda (ExHentai returned igneous=\(igneous))."
        )
      }
      return IgneousResult(
        success: false,
        igneous: nil,
        error: "Sad panda — ExHentai did not issue an igneous cookie."
      )
    } catch {
      return IgneousResult(success: false, igneous: nil, error: error.localizedDescription)
    }
  }

  static func fetchHomeSk(ipbMemberId: String, ipbPassHash: String) async -> String? {
    guard let url = URL(string: "https://e-hentai.org/home.php") else { return nil }
    var req = URLRequest(url: url)
    req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
    req.setValue("ipb_member_id=\(ipbMemberId); ipb_pass_hash=\(ipbPassHash)", forHTTPHeaderField: "Cookie")
    if let (_, _, cookies) = try? await performRequest(req) {
      return cookies["sk"]
    }
    return nil
  }

  static func fetchForumUsername(ipbMemberId: String, ipbPassHash: String) async -> String? {
    guard let url = URL(string: "https://forums.e-hentai.org/index.php?showuser=\(ipbMemberId)") else { return nil }
    var req = URLRequest(url: url)
    req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
    req.setValue("ipb_member_id=\(ipbMemberId); ipb_pass_hash=\(ipbPassHash)", forHTTPHeaderField: "Cookie")

    guard let (data, _, _) = try? await performRequest(req),
          let html = String(data: data, encoding: .utf8) else {
      return nil
    }
    if html.contains("class=\"pcen\"") || html.contains("id=\"userlinksguest\"") {
      return nil
    }
    if let name = firstMatch(in: html, pattern: #"class="home"[^>]*>[\s\S]*?<b>\s*<a[^>]*>([^<]+)</a>"#) {
      return name.trimmingCharacters(in: .whitespacesAndNewlines)
    }
    if let profile = firstMatch(in: html, pattern: #"id="profilename"[^>]*>([^<]+)<"#) {
      return profile.trimmingCharacters(in: .whitespacesAndNewlines)
    }
    return nil
  }

  private static func parseForumLoginError(html: String) -> String {
    if html.lowercased().contains("captcha") {
      return "E-Hentai requires a CAPTCHA. Please use the Web Login tab."
    }
    if let err = firstMatch(in: html, pattern: #"class="postcolor"[^>]*>([\s\S]*?)</div>"#) {
      let cleaned = err.replacingOccurrences(of: #"<[^>]+>"#, with: " ", options: .regularExpression)
        .trimmingCharacters(in: .whitespacesAndNewlines)
      if !cleaned.isEmpty {
        return cleaned
      }
    }
    return "Login failed — check username/password, or use Web Login if CAPTCHA is required."
  }

  private static func firstMatch(in text: String, pattern: String) -> String? {
    guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else {
      return nil
    }
    let ns = text as NSString
    let range = NSRange(location: 0, length: ns.length)
    guard let match = regex.firstMatch(in: text, options: [], range: range), match.numberOfRanges > 1 else {
      return nil
    }
    return ns.substring(with: match.range(at: 1))
  }

  @MainActor
  static func clearAllWebCookies() {
    let store = WKWebsiteDataStore.default().httpCookieStore
    store.getAllCookies { cookies in
      for cookie in cookies {
        if cookie.domain.contains("e-hentai") || cookie.domain.contains("exhentai") {
          store.delete(cookie)
        }
      }
    }
    if let sharedCookies = HTTPCookieStorage.shared.cookies {
      for cookie in sharedCookies {
        if cookie.domain.contains("e-hentai") || cookie.domain.contains("exhentai") {
          HTTPCookieStorage.shared.deleteCookie(cookie)
        }
      }
    }
  }
}

// MARK: - Native WKWebView Login & Verification Controller

private enum EHWebAuthMode {
  case webLogin
  case verifyCookies(ipbMemberId: String, ipbPassHash: String, igneous: String)
}

@MainActor
private final class EHWebAuthViewController: UIViewController, WKNavigationDelegate {
  private let mode: EHWebAuthMode
  private let onFinish: (LoginCookieResult) -> Void
  private var didFinish = false
  private var isCompleting = false
  private var webView: WKWebView!

  init(mode: EHWebAuthMode, onFinish: @escaping (LoginCookieResult) -> Void) {
    self.mode = mode
    self.onFinish = onFinish
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  private static let autofillEnhanceScript = """
    (function() {
      function enhanceLoginForm() {
        var forms = document.querySelectorAll('form');
        for (var i = 0; i < forms.length; i++) {
          if (forms[i].getAttribute('autocomplete') === 'off') {
            forms[i].setAttribute('autocomplete', 'on');
          }
        }
        var userInputs = document.querySelectorAll(
          'input[name="UserName"], input[name="username"], input[name="user"], input[id*="user" i]'
        );
        for (var j = 0; j < userInputs.length; j++) {
          var u = userInputs[j];
          if (u.type === 'hidden') continue;
          u.setAttribute('autocomplete', 'username');
          u.setAttribute('autocapitalize', 'none');
          u.setAttribute('autocorrect', 'off');
          u.setAttribute('spellcheck', 'false');
        }
        var passInputs = document.querySelectorAll(
          'input[name="PassWord"], input[name="password"], input[type="password"]'
        );
        for (var k = 0; k < passInputs.length; k++) {
          var p = passInputs[k];
          p.setAttribute('autocomplete', 'current-password');
        }
      }
      enhanceLoginForm();
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', enhanceLoginForm);
      }
      if (typeof MutationObserver !== 'undefined' && document.documentElement) {
        new MutationObserver(enhanceLoginForm).observe(document.documentElement, {
          childList: true,
          subtree: true
        });
      }
    })();
    """

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground

    let config = WKWebViewConfiguration()
    config.websiteDataStore = .default()
    config.defaultWebpagePreferences.allowsContentJavaScript = true

    // Tag E-Hentai's legacy IPB login inputs with standard HTML autocomplete="username" / "current-password"
    // so iOS Password Manager (Apple Passwords, 1Password, Bitwarden, etc.) recognizes them immediately.
    let autofillScript = WKUserScript(
      source: Self.autofillEnhanceScript,
      injectionTime: .atDocumentEnd,
      forMainFrameOnly: false
    )
    config.userContentController.addUserScript(autofillScript)

    if case let .verifyCookies(memberId, passHash, igneous) = mode {
      var js = """
        document.cookie = "ipb_member_id=\(memberId); path=/; domain=.e-hentai.org";
        document.cookie = "ipb_pass_hash=\(passHash); path=/; domain=.e-hentai.org";
        """
      if EHAuthService.isValidIgneous(igneous) {
        js += "\ndocument.cookie = \"igneous=\(igneous); path=/; domain=.exhentai.org\";"
      }
      let script = WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: false)
      config.userContentController.addUserScript(script)
    }

    webView = WKWebView(frame: .zero, configuration: config)
    webView.navigationDelegate = self
    webView.scrollView.keyboardDismissMode = .interactive
    webView.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(webView)
    NSLayoutConstraint.activate([
      webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
      webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
    ])

    navigationItem.leftBarButtonItem = UIBarButtonItem(
      barButtonSystemItem: .cancel,
      target: self,
      action: #selector(handleCancel)
    )

    switch mode {
    case .webLogin:
      title = "E-Hentai Web Login"
      navigationItem.rightBarButtonItem = UIBarButtonItem(
        title: "Extract",
        style: .done,
        target: self,
        action: #selector(handleManualExtract)
      )
      clearCookiesAndLoad(urlString: "https://forums.e-hentai.org/index.php?act=Login&CODE=00")

    case let .verifyCookies(memberId, passHash, igneous):
      title = "Verifying Cookies..."
      injectCookiesAndLoad(memberId: memberId, passHash: passHash, igneous: igneous)
    }
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    if isBeingDismissed && !didFinish {
      finish(
        LoginCookieResult(
          success: false,
          ipbMemberId: nil,
          ipbPassHash: nil,
          igneous: nil,
          sk: nil,
          userName: nil,
          error: "Cancelled."
        ),
        shouldDismiss: false
      )
    }
  }

  private func clearCookiesAndLoad(urlString: String) {
    let store = webView.configuration.websiteDataStore.httpCookieStore
    store.getAllCookies { [weak self] cookies in
      let group = DispatchGroup()
      for cookie in cookies where cookie.domain.contains("e-hentai") || cookie.domain.contains("exhentai") {
        group.enter()
        store.delete(cookie) { group.leave() }
      }
      group.notify(queue: .main) {
        if let url = URL(string: urlString) {
          self?.webView.load(URLRequest(url: url))
        }
      }
    }
  }

  private func injectCookiesAndLoad(memberId: String, passHash: String, igneous: String) {
    let store = webView.configuration.websiteDataStore.httpCookieStore
    var cookiesToSet: [HTTPCookie] = []
    let domains = [".e-hentai.org", "forums.e-hentai.org", ".exhentai.org"]
    for domain in domains {
      if let c1 = HTTPCookie(properties: [
        .domain: domain,
        .path: "/",
        .name: "ipb_member_id",
        .value: memberId,
      ]) {
        cookiesToSet.append(c1)
      }
      if let c2 = HTTPCookie(properties: [
        .domain: domain,
        .path: "/",
        .name: "ipb_pass_hash",
        .value: passHash,
      ]) {
        cookiesToSet.append(c2)
      }
      if EHAuthService.isValidIgneous(igneous),
         let c3 = HTTPCookie(properties: [
           .domain: domain,
           .path: "/",
           .name: "igneous",
           .value: igneous,
         ]) {
        cookiesToSet.append(c3)
      }
    }

    let group = DispatchGroup()
    for cookie in cookiesToSet {
      group.enter()
      store.setCookie(cookie) { group.leave() }
    }
    group.notify(queue: .main) { [weak self] in
      if let url = URL(string: "https://forums.e-hentai.org/index.php") {
        self?.webView.load(URLRequest(url: url))
      }
    }
  }

  @objc private func handleCancel() {
    finish(
      LoginCookieResult(
        success: false,
        ipbMemberId: nil,
        ipbPassHash: nil,
        igneous: nil,
        sk: nil,
        userName: nil,
        error: "Cancelled."
      ),
      shouldDismiss: true
    )
  }

  @objc private func handleManualExtract() {
    checkWebLoginCookies(showAlertIfMissing: true)
  }

  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    if case .webLogin = mode {
      checkWebLoginCookies(showAlertIfMissing: false)
    }
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    webView.evaluateJavaScript(Self.autofillEnhanceScript, completionHandler: nil)
    switch mode {
    case .webLogin:
      checkWebLoginCookies(showAlertIfMissing: false)
    case let .verifyCookies(memberId, passHash, igneous):
      checkCookieVerification(memberId: memberId, passHash: passHash, igneous: igneous)
    }
  }

  private func checkWebLoginCookies(showAlertIfMissing: Bool) {
    guard !isCompleting && !didFinish else { return }
    let store = webView.configuration.websiteDataStore.httpCookieStore
    store.getAllCookies { [weak self] cookies in
      guard let self, !self.isCompleting, !self.didFinish else { return }
      var map: [String: String] = [:]
      for c in cookies where c.domain.contains("e-hentai") || c.domain.contains("exhentai") {
        if !c.value.isEmpty {
          map[c.name] = c.value
        }
      }
      let memberId = map["ipb_member_id"]
      let passHash = map["ipb_pass_hash"]
      let webIgneous = map["igneous"]
      let webSk = map["sk"]

      if let memberId, !memberId.isEmpty, memberId != "0",
         let passHash, !passHash.isEmpty, passHash != "0" {
        self.isCompleting = true
        self.title = "Retrieving ExHentai cookies..."
        Task {
          var finalIgneous: String? = EHAuthService.isValidIgneous(webIgneous) ? webIgneous : nil
          if finalIgneous == nil {
            let res = await EHAuthService.refreshIgneous(ipbMemberId: memberId, ipbPassHash: passHash)
            if res.success {
              finalIgneous = res.igneous
            }
          }
          var sk = webSk
          if sk == nil {
            sk = await EHAuthService.fetchHomeSk(ipbMemberId: memberId, ipbPassHash: passHash)
          }
          let profileName = await EHAuthService.fetchForumUsername(ipbMemberId: memberId, ipbPassHash: passHash)
          let userName = profileName ?? "EHUser"
          await MainActor.run {
            self.finish(
              LoginCookieResult(
                success: true,
                ipbMemberId: memberId,
                ipbPassHash: passHash,
                igneous: finalIgneous,
                sk: sk,
                userName: userName,
                error: nil
              ),
              shouldDismiss: true
            )
          }
        }
      } else if showAlertIfMissing {
        let alert = UIAlertController(
          title: "Not Logged In Yet",
          message: "Finish signing in on the page first so ipb_member_id and ipb_pass_hash are issued.",
          preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        self.present(alert, animated: true)
      }
    }
  }

  private func checkCookieVerification(memberId: String, passHash: String, igneous: String) {
    guard !isCompleting && !didFinish else { return }
    guard let currentUrl = webView.url?.absoluteString, currentUrl.contains("forums.e-hentai.org") else {
      return
    }

    webView.evaluateJavaScript("document.querySelector('#userlinksguest')?.innerText ?? ''") { [weak self] guestVal, _ in
      guard let self, !self.isCompleting, !self.didFinish else { return }
      let guestText = (guestVal as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      if !guestText.isEmpty && guestText != "null" {
        self.finish(
          LoginCookieResult(
            success: false,
            ipbMemberId: nil,
            ipbPassHash: nil,
            igneous: nil,
            sk: nil,
            userName: nil,
            error: "Invalid cookies — E-Hentai forums shows a guest session."
          ),
          shouldDismiss: true
        )
        return
      }

      self.webView.evaluateJavaScript("document.querySelector('.home > b > a')?.innerText ?? ''") { [weak self] userVal, _ in
        guard let self, !self.isCompleting, !self.didFinish else { return }
        let userName = (userVal as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if userName.isEmpty || userName == "null" {
          return
        }
        self.isCompleting = true
        self.title = "Fetching ExHentai cookie..."
        Task {
          var finalIgneous: String? = EHAuthService.isValidIgneous(igneous) ? igneous : nil
          if finalIgneous == nil {
            let res = await EHAuthService.refreshIgneous(ipbMemberId: memberId, ipbPassHash: passHash)
            if res.success {
              finalIgneous = res.igneous
            }
          }
          let sk = await EHAuthService.fetchHomeSk(ipbMemberId: memberId, ipbPassHash: passHash)
          await MainActor.run {
            self.finish(
              LoginCookieResult(
                success: true,
                ipbMemberId: memberId,
                ipbPassHash: passHash,
                igneous: finalIgneous,
                sk: sk,
                userName: userName,
                error: nil
              ),
              shouldDismiss: true
            )
          }
        }
      }
    }
  }

  private func finish(_ result: LoginCookieResult, shouldDismiss: Bool) {
    guard !didFinish else { return }
    didFinish = true
    if shouldDismiss {
      let presenter = navigationController?.presentingViewController ?? presentingViewController
      if let presenter {
        presenter.dismiss(animated: true) {
          self.onFinish(result)
        }
      } else {
        dismiss(animated: true) {
          self.onFinish(result)
        }
      }
    } else {
      onFinish(result)
    }
  }
}

private enum DuoOfflineFileStore {
  private static let folderName = "JHenTaiDownloads"

  static var rootDirectory: URL {
    let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    let dir = docs.appendingPathComponent(folderName, isDirectory: true)
    if !FileManager.default.fileExists(atPath: dir.path) {
      try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }
    return dir
  }

  static func resolvedUrl(relativePath: String) -> URL? {
    let cleaned = relativePath.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    guard !cleaned.isEmpty, !cleaned.contains("..") else { return nil }
    return rootDirectory.appendingPathComponent(cleaned)
  }

  static func exists(relativePath: String) -> Bool {
    guard let url = resolvedUrl(relativePath: relativePath) else { return false }
    return FileManager.default.fileExists(atPath: url.path)
  }

  static func fileUrlIfExists(relativePath: String) -> URL? {
    guard let url = resolvedUrl(relativePath: relativePath),
          FileManager.default.fileExists(atPath: url.path) else {
      return nil
    }
    return url
  }

  static func readData(relativePath: String) -> Data? {
    guard let url = fileUrlIfExists(relativePath: relativePath) else { return nil }
    return try? Data(contentsOf: url)
  }

  static func download(url: String, relativePath: String, cookieHeader: String, allowedOrigin: String = "") async -> Bool {
    guard let remoteUrl = URL(string: url),
          let destUrl = resolvedUrl(relativePath: relativePath) else {
      return false
    }
    do {
      let parent = destUrl.deletingLastPathComponent()
      if !FileManager.default.fileExists(atPath: parent.path) {
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
      }
      let (data, response) = try await EHCookiePolicy.fetchData(
        url: remoteUrl,
        cookieHeader: cookieHeader,
        allowedOrigin: allowedOrigin.isEmpty ? nil : allowedOrigin,
        timeout: 30
      )
      if let http = response as? HTTPURLResponse, http.statusCode >= 400 {
        return false
      }
      guard data.count > 256 else { return false }
      try data.write(to: destUrl, options: [.atomic])
      return true
    } catch {
      return false
    }
  }

  static func deleteDirectory(relativePath: String) {
    let target: URL
    if relativePath.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      target = rootDirectory
    } else if let resolved = resolvedUrl(relativePath: relativePath) {
      target = resolved
    } else {
      return
    }
    try? FileManager.default.removeItem(at: target)
  }

  static func totalSizeBytes() -> Int64 {
    let fm = FileManager.default
    guard let enumerator = fm.enumerator(
      at: rootDirectory,
      includingPropertiesForKeys: [.fileSizeKey, .isRegularFileKey],
      options: [.skipsHiddenFiles]
    ) else {
      return 0
    }
    var total: Int64 = 0
    for case let fileURL as URL in enumerator {
      if let values = try? fileURL.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey]),
         values.isRegularFile == true,
         let size = values.fileSize {
        total += Int64(size)
      }
    }
    return total
  }
}

@MainActor
private final class DuoPrivacyBlurHelper {
  private let windowProvider: () -> UIWindow?
  private var enabled = false
  private var blurView: UIVisualEffectView?

  init(windowProvider: @escaping () -> UIWindow?) {
    self.windowProvider = windowProvider
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleWillResignActive),
      name: UIApplication.willResignActiveNotification,
      object: nil
    )
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleDidBecomeActive),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
  }

  func setEnabled(_ value: Bool) {
    enabled = value
    if !value {
      removeBlur()
    }
  }

  @objc private func handleWillResignActive() {
    guard enabled, blurView == nil, let window = windowProvider() else { return }
    let effect = UIBlurEffect(style: .systemChromeMaterial)
    let view = UIVisualEffectView(effect: effect)
    view.frame = window.bounds
    view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.isUserInteractionEnabled = false
    window.addSubview(view)
    blurView = view
  }

  @objc private func handleDidBecomeActive() {
    removeBlur()
  }

  private func removeBlur() {
    blurView?.removeFromSuperview()
    blurView = nil
  }
}

@MainActor
private final class DuoReaderPinchHelper: NSObject, UIGestureRecognizerDelegate {
  private let onScaleChange: (Double) -> Void
  private weak var attachedWindow: UIWindow?
  private var recognizer: UIPinchGestureRecognizer?
  private var lastEmit: TimeInterval = 0

  init(onScaleChange: @escaping (Double) -> Void) {
    self.onScaleChange = onScaleChange
    super.init()
  }

  func attach(to window: UIWindow) {
    detach()
    let pinch = UIPinchGestureRecognizer(target: self, action: #selector(handlePinch(_:)))
    pinch.cancelsTouchesInView = false
    pinch.delegate = self
    window.addGestureRecognizer(pinch)
    self.recognizer = pinch
    self.attachedWindow = window
  }

  func detach() {
    if let recognizer, let attachedWindow {
      attachedWindow.removeGestureRecognizer(recognizer)
    }
    recognizer = nil
    attachedWindow = nil
  }

  @objc private func handlePinch(_ gr: UIPinchGestureRecognizer) {
    if gr.state == .began {
      lastEmit = 0
      return
    }
    if gr.state == .changed || gr.state == .ended {
      let now = Date().timeIntervalSince1970
      if gr.state == .changed && now - lastEmit < 0.05 { return }
      let factor = Double(gr.scale)
      if abs(factor - 1.0) > 0.015 {
        lastEmit = now
        gr.scale = 1.0
        onScaleChange(factor)
      } else if gr.state == .ended {
        gr.scale = 1.0
      }
    }
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    return true
  }
}

private final class DuoPhotoPickerCoordinator: NSObject, PHPickerViewControllerDelegate {
  private let completion: (String?) -> Void
  private var didComplete = false

  init(completion: @escaping (String?) -> Void) {
    self.completion = completion
  }

  private func finish(_ value: String?) {
    guard !didComplete else { return }
    didComplete = true
    DispatchQueue.main.async {
      self.completion(value)
    }
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    guard let provider = results.first?.itemProvider,
          provider.canLoadObject(ofClass: UIImage.self) else {
      finish(nil)
      return
    }
    provider.loadObject(ofClass: UIImage.self) { [weak self] obj, _ in
      guard let image = obj as? UIImage else {
        self?.finish(nil)
        return
      }
      let maxSide: CGFloat = 1024
      let size = image.size
      var finalImg = image
      if max(size.width, size.height) > maxSide {
        let ratio = maxSide / max(size.width, size.height)
        let target = CGSize(width: size.width * ratio, height: size.height * ratio)
        let renderer = UIGraphicsImageRenderer(size: target)
        finalImg = renderer.image { _ in
          image.draw(in: CGRect(origin: .zero, size: target))
        }
      }
      guard let jpeg = finalImg.jpegData(compressionQuality: 0.85) else {
        self?.finish(nil)
        return
      }
      self?.finish(jpeg.base64EncodedString())
    }
  }
}
