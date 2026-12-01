import UIKit
internal import NitroModules

final class HybridDuoFold: HybridDuoFoldSpec {
  private var tracker: DuoDivisionTrackerView?
  private var callback: (any Callback<ScreenMetrics, Void>)?
  private let defaults = UserDefaults.standard
  private let prefix = "jhentai_nitro_"

  func getMetrics() throws -> ScreenMetrics {
    if Thread.isMainThread {
      return MainActor.assumeIsolated { readCurrentMetrics() }
    }
    return DispatchQueue.main.sync {
      MainActor.assumeIsolated { readCurrentMetrics() }
    }
  }

  func startObserving(onChange: any Callback<ScreenMetrics, Void>) throws {
    self.callback = onChange
    DispatchQueue.main.async { [weak self] in
      self?.installTrackerIfNeeded()
      if let self {
        let current = self.readCurrentMetrics()
        try? self.callback?.callSync(current)
      }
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
  private func installTrackerIfNeeded() {
    guard let window = activeWindow() else { return }
    if let existing = tracker, existing.superview === window {
      return
    }
    tracker?.removeFromSuperview()
    let view = DuoDivisionTrackerView(frame: window.bounds)
    view.onLayout = { [weak self] in
      guard let self else { return }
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
