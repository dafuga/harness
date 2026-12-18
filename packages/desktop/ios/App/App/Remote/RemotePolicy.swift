import Foundation

#if DEBUG
/// Simulator and check fixtures only. This type does not exist in a Release build, so nothing
/// there can turn a local relay on.
enum RemoteDebug {
    static var loopback = ProcessInfo.processInfo.arguments.contains("-HarnessRemoteLoopback")
}
#endif

/// Which relays this phone asks at all.
enum RemotePolicy {
    // Only device builds paired with a verified Hub release include this signed manifest.
    static let tasksURL: URL? = {
        guard let file = Bundle.main.url(forResource: "hub-release", withExtension: "json", subdirectory: "public"),
              let data = try? Data(contentsOf: file) else { return nil }
        return tasksDestination(data)
    }()

    static func tasksDestination(_ data: Data) -> URL? {
        struct Release: Decodable {
            let archive: String
            let version: String
            let tasks: URL
        }
        guard let release = try? JSONDecoder().decode(Release.self, from: data),
              release.archive.range(of: #"\A[a-f0-9]{64}\z"#, options: .regularExpression) != nil,
              UInt64(release.version) != nil,
              let host = release.tasks.host, host.hasSuffix(".dafuga-harness.pages.dev"),
              release.tasks.absoluteString == "https://\(host)/preview/tasks"
        else { return nil }
        return release.tasks
    }

    /// Only a tap in the bundled main frame can present the isolated Hub browser.
    struct TasksTap {
        let scheme: String
        let host: String
        let tapped: Bool
        let sourceMain: Bool
        let targetMain: Bool

        func permits(_ url: URL, destination: URL?) -> Bool? {
            guard url.absoluteString == destination?.absoluteString else { return nil }
            return scheme == "capacitor" && host == "localhost" && tapped && sourceMain && targetMain
        }
    }

    private static func local(_ host: String) -> Bool {
        ["localhost", "::1", "0.0.0.0"].contains(host) || host.hasPrefix("127.")
    }

    /// A relay is an exact https origin of another machine: no path, no user information, and
    /// no fallback to this device. A Debug build may opt in to plain http on this machine.
    static func origin(_ text: String) -> URL? {
        guard let url = URL(string: text), let scheme = url.scheme, let host = url.host, !host.isEmpty,
            url.path.isEmpty, url.query == nil, url.fragment == nil, url.user == nil, url.password == nil
        else { return nil }
        if scheme == "https" && !local(host) { return url }
        #if DEBUG
        if RemoteDebug.loopback && scheme == "http" && local(host) { return url }
        #endif
        return nil
    }

    /// Where a device opens its socket. The credential travels in a header, never here.
    static func socket(_ origin: URL, hostId: String) -> URL? {
        var parts = URLComponents(url: origin, resolvingAgainstBaseURL: false)
        parts?.scheme = origin.scheme == "https" ? "wss" : "ws"
        parts?.path = "/v1/hosts/\(hostId)/connect"
        return parts?.url
    }
}
