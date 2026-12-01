import Foundation
import UIKit
import WebKit
internal import NitroModules

final class HybridDuoFold: HybridDuoFoldSpec {
  private var tracker: DuoDivisionTrackerView?
  private var keyboardHelper: DuoKeyboardDismissHelper?
  private var callback: (any Callback<ScreenMetrics, Void>)?
  private var scrollEndCallback: (any Callback<(), Void>)?
  private var scrollPollTimer: Timer?
  private var lastScrollTriggerTime: TimeInterval = 0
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
    }
  }

  func openUrl(url: String) throws {
    guard let parsed = URL(string: url) else { return }
    DispatchQueue.main.async {
      UIApplication.shared.open(parsed, options: [:], completionHandler: nil)
    }
  }

  @MainActor
  private func checkScrollNearBottom() {
    guard let callback = scrollEndCallback, let window = activeWindow() else { return }
    let now = Date().timeIntervalSince1970
    if now - lastScrollTriggerTime < 0.8 { return }
    if hasVisibleScrollViewNearBottom(in: window, threshold: 700) {
      lastScrollTriggerTime = now
      try? callback.callSync()
    }
  }

  @MainActor
  private func hasVisibleScrollViewNearBottom(in view: UIView, threshold: CGFloat) -> Bool {
    if view.isHidden || view.alpha < 0.01 { return false }
    if view is WKWebView { return false }
    if let sv = view as? UIScrollView {
      let visibleHeight = sv.bounds.height
      let contentHeight = sv.contentSize.height
      if visibleHeight > 200 && contentHeight > visibleHeight + 100 {
        let bottomEdge = sv.contentOffset.y + visibleHeight
        if bottomEdge >= contentHeight - threshold {
          return true
        }
      }
    }
    for sub in view.subviews {
      if hasVisibleScrollViewNearBottom(in: sub, threshold: threshold) {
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
    } else if placeholder.contains("required") || placeholder.contains("optional") {
      // Cookie inputs: disable autocapitalization/autocorrection for hex hashes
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
    completionHandler(request)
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
      dismiss(animated: true) {
        self.onFinish(result)
      }
    } else {
      onFinish(result)
    }
  }
}
