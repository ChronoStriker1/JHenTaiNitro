import Foundation

struct ScopedHttpResult {
  let status: Int
  let data: Data
}

enum EHCookiePolicy {
  private static let allowedDomains = ["e-hentai.org", "exhentai.org"]
  private static let userAgent =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"

  #if JHENTAI_COOKIE_REDIRECT_TEST
  static var testAllowedHostOverride: String?
  #endif

  static func allowsCookies(for url: URL?) -> Bool {
    guard let url,
          let scheme = url.scheme?.lowercased(),
          let rawHost = url.host?.lowercased(),
          !rawHost.isEmpty,
          !rawHost.hasPrefix("."),
          !rawHost.hasSuffix("."),
          !rawHost.contains("..") else {
      return false
    }
    #if JHENTAI_COOKIE_REDIRECT_TEST
    if let override = testAllowedHostOverride?.lowercased(),
       (scheme == "http" || scheme == "https"),
       rawHost == override {
      return true
    }
    #endif
    guard scheme == "https" else {
      return false
    }
    return allowedDomains.contains { domain in
      rawHost == domain || rawHost.hasSuffix(".\(domain)")
    }
  }

  static func fetchData(
    url: URL,
    cookieHeader: String,
    method: String = "GET",
    contentType: String? = nil,
    accept: String? = nil,
    body: Data? = nil,
    timeout: TimeInterval = 30
  ) async throws -> (Data, URLResponse) {
    let config = URLSessionConfiguration.ephemeral
    config.httpCookieAcceptPolicy = .never
    config.httpShouldSetCookies = false
    config.httpCookieStorage = nil
    config.timeoutIntervalForRequest = timeout
    let delegate = SafeCookieRedirectDelegate(cookieHeader: cookieHeader)
    let session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }

    var req = URLRequest(url: url)
    req.httpMethod = method.isEmpty ? "GET" : method
    req.timeoutInterval = timeout
    req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
    if let contentType, !contentType.isEmpty {
      req.setValue(contentType, forHTTPHeaderField: "Content-Type")
    }
    if let accept, !accept.isEmpty {
      req.setValue(accept, forHTTPHeaderField: "Accept")
    }
    if let body, !body.isEmpty {
      req.httpBody = body
    }
    if !cookieHeader.isEmpty && allowsCookies(for: url) {
      req.setValue(cookieHeader, forHTTPHeaderField: "Cookie")
    }
    return try await session.data(for: req)
  }

  static func fetchScopedHttp(
    url: URL,
    method: String,
    contentType: String,
    accept: String,
    bodyBase64: String,
    cookieHeader: String
  ) async throws -> ScopedHttpResult {
    let bodyData = bodyBase64.isEmpty ? nil : Data(base64Encoded: bodyBase64)
    let (data, response) = try await fetchData(
      url: url,
      cookieHeader: cookieHeader,
      method: method,
      contentType: contentType.isEmpty ? nil : contentType,
      accept: accept.isEmpty ? nil : accept,
      body: bodyData,
      timeout: 30
    )
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    return ScopedHttpResult(status: status, data: data)
  }
}

final class SafeCookieRedirectDelegate: NSObject, URLSessionTaskDelegate {
  private let cookieHeader: String

  init(cookieHeader: String) {
    self.cookieHeader = cookieHeader
  }

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    var nextRequest = request
    if !cookieHeader.isEmpty && EHCookiePolicy.allowsCookies(for: nextRequest.url) {
      nextRequest.setValue(cookieHeader, forHTTPHeaderField: "Cookie")
    } else {
      nextRequest.setValue(nil, forHTTPHeaderField: "Cookie")
    }
    completionHandler(nextRequest)
  }
}
