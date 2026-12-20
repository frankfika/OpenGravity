import Foundation
import Security

final class TestCA: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  let ca: SecCertificate
  let expectedPort: Int

  init(_ ca: SecCertificate, expectedPort: Int) {
    self.ca = ca
    self.expectedPort = expectedPort
  }

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    didReceive challenge: URLAuthenticationChallenge,
    completionHandler: @escaping @Sendable (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
  ) {
    let space = challenge.protectionSpace
    guard
      space.authenticationMethod == NSURLAuthenticationMethodServerTrust,
      space.host == "localhost",
      space.port == expectedPort,
      let trust = space.serverTrust,
      SecTrustSetAnchorCertificates(trust, [ca] as CFArray) == errSecSuccess,
      SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess,
      SecTrustEvaluateWithError(trust, nil)
    else {
      return completionHandler(.cancelAuthenticationChallenge, nil)
    }
    completionHandler(.useCredential, URLCredential(trust: trust))
  }

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping @Sendable (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
}

@main
struct Runner {
  static func output(_ value: String) {
    FileHandle.standardOutput.write(Data((value + "\n").utf8))
  }

  static func fail(_ message: String, code: Int32 = 1) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(code)
  }

  @MainActor
  static func main() async {
    let args = CommandLine.arguments
    guard args.count == 5 else {
      fail("Native login failed invalid arguments", code: 2)
    }

    let issuer = args[1]
    let clientID = args[2]
    let resourceRaw = args[3]
    let caPath = args[4]

    guard
      let issuerComponents = URLComponents(string: issuer),
      issuerComponents.scheme == "https",
      issuerComponents.host == "localhost",
      let expectedPort = issuerComponents.port,
      expectedPort > 0 && expectedPort <= 65535,
      issuerComponents.path.isEmpty,
      issuerComponents.query == nil,
      issuerComponents.fragment == nil,
      issuerComponents.user == nil,
      issuerComponents.password == nil
    else {
      fail("Native login failed non-local issuer", code: 2)
    }

    guard
      !clientID.isEmpty,
      let resourceURL = URL(string: resourceRaw),
      resourceURL.scheme == "https",
      let resourceHost = resourceURL.host,
      resourceHost.hasSuffix(".invalid"),
      let authorizationURL = URL(string: issuer + "/auth"),
      let tokenURL = URL(string: issuer + "/token")
    else {
      fail("Native login failed invalid local registration", code: 2)
    }

    var exitCode: Int32 = 0
    do {
      let caData = try Data(contentsOf: URL(fileURLWithPath: caPath))
      guard let ca = SecCertificateCreateWithData(nil, caData as CFData) else {
        fail("Native login failed invalid CA certificate", code: 2)
      }
      let delegate = TestCA(ca, expectedPort: expectedPort)
      let registration = StudioLogin.Registration(
        issuer: issuer,
        clientID: clientID,
        resource: resourceURL,
        authorizationURL: authorizationURL,
        tokenURL: tokenURL
      )
      let login = try StudioLogin(
        registration: registration,
        timeout: .seconds(25),
        openBrowser: { url in
          output(url.absoluteString)
          return true
        },
        exchange: { req in
          guard
            let reqURL = req.url,
            reqURL.scheme == "https",
            reqURL.host == "localhost",
            reqURL.port == expectedPort
          else {
            throw URLError(.unsupportedURL)
          }
          let config = URLSessionConfiguration.ephemeral
          config.httpCookieStorage = nil
          config.urlCredentialStorage = nil
          config.urlCache = nil
          config.connectionProxyDictionary = [:]
          let session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
          defer { session.invalidateAndCancel() }
          let (data, res) = try await session.data(for: req)
          guard let http = res as? HTTPURLResponse else {
            throw URLError(.badServerResponse)
          }
          return (data, http)
        }
      )
      defer { login.cancel() }
      try await login.login()
      if let token = login.accessToken, !token.isEmpty {
        output(token)
      } else {
        FileHandle.standardError.write(Data("Native login failed missing access token\n".utf8))
        exitCode = 1
      }
    } catch {
      FileHandle.standardError.write(
        Data("Native login failed \(type(of: error)) \((error as NSError).code)\n".utf8)
      )
      exitCode = 1
    }
    if exitCode != 0 {
      exit(exitCode)
    }
  }
}
