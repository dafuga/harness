import Foundation

// Native checks of the Harness phone plugins. They run the real Swift of the app on this Mac,
// without a simulator, a relay, a Hub or a keychain: scripts/check-ios-native.ts compiles every
// file of ios/App/App/Remote and ios/App/App/Account except the Capacitor plugins together with
// this folder, once as Debug and once as Release. Nothing here is proof of a connection to a
// real computer or a real Hub.

#if DEBUG
let flavor = "Debug"
#else
let flavor = "Release"
#endif

func tasksChecks() {
    let tasks = "https://test.dafuga-harness.pages.dev/preview/tasks"
    func release(_ address: String) -> URL? {
        let digest = String(repeating: "a", count: 64)
        let json = #"{"archive":"\#(digest)","version":"123","tasks":"\#(address)"}"#
        return RemotePolicy.tasksDestination(Data(json.utf8))
    }
    let destination = release(tasks)
    check(destination?.absoluteString == tasks, "bundled Hub release admits its exact Tasks URL")
    check(RemotePolicy.tasksDestination(Data()) == nil && release(tasks + "?x") == nil
          && release("https://other.invalid/preview/tasks") == nil
          && release("http://test.dafuga-harness.pages.dev/preview/tasks") == nil,
          "missing, foreign, insecure and parameterized Tasks manifests fail closed")
    func admits(_ path: String, origin: (String, String) = ("capacitor", "localhost"),
                tapped: Bool = true, frames: (Bool, Bool) = (true, true)) -> Bool? {
        guard let url = URL(string: path) else { return false }
        let tap = RemotePolicy.TasksTap(scheme: origin.0, host: origin.1, tapped: tapped,
                                        sourceMain: frames.0, targetMain: frames.1)
        return tap.permits(url, destination: destination)
    }
    check(admits(tasks) == true, "a bundled Tasks tap opens the isolated Hub")
    check(admits(tasks, origin: ("https", "localhost")) == false
          && admits(tasks, origin: ("capacitor", "other")) == false,
          "remote frames cannot present Tasks")
    check(admits(tasks, tapped: false) == false && admits(tasks, frames: (false, true)) == false
          && admits(tasks, frames: (true, false)) == false, "scripts, child frames and popups cannot present Tasks")
    check(["?data=sample", "#personal", "/", "/other"].allSatisfy { admits(tasks + $0) == nil },
          "other destinations never enter the Tasks handler")
}

func policyChecks() {
    tasksChecks()
    check(RemotePolicy.origin("https://relay.example.invalid") != nil, "an https origin of another machine is a relay")
    let refused = [
        "http://relay.example.invalid", "https://relay.example.invalid/", "https://relay.example.invalid/x",
        "https://user@relay.example.invalid", "https://localhost", "https://127.0.0.1:8787", "wss://relay.example.invalid", ""
    ]
    check(refused.allSatisfy { RemotePolicy.origin($0) == nil }, "plain http, a path, user information and this device are refused")
    let local = ["http://127.0.0.1:8787", "http://localhost:8787"]
    #if DEBUG
    RemoteDebug.loopback = false
    check(local.allSatisfy { RemotePolicy.origin($0) == nil }, "Debug without the opt-in refuses a local relay")
    RemoteDebug.loopback = true
    check(local.allSatisfy { RemotePolicy.origin($0) != nil }, "Debug with the opt-in accepts plain http on this machine only")
    check(RemotePolicy.origin("http://relay.example.invalid") == nil, "the opt-in never accepts plain http of another machine")
    RemoteDebug.loopback = false
    #else
    check(local.allSatisfy { RemotePolicy.origin($0) == nil }, "Release refuses a local relay; the opt-in does not exist in it")
    #endif
    let socket = RemotePolicy.origin("https://relay.example.invalid").flatMap { RemotePolicy.socket($0, hostId: "abc") }
    check(socket?.absoluteString == "wss://relay.example.invalid/v1/hosts/abc/connect", "the socket address holds no credential")
}

print("Harness native checks (\(flavor))")
policyChecks()
attachChecks()
lockChecks()
staleChecks()
revocationChecks()
homeWorkChecks()
homeOwnerChecks()
mutationChecks()
requestChecks()
savedCopyChecks()
mediaChecks()
authorityChecks()
denialChecks()
budgetChecks()
trackerReplicaChecks()
trackerCursorAndBackgroundChecks()
trackerReplicaBudgetChecks()
trackerWriteOutboxChecks()
trackerReminderStoreChecks()
trackerLifecycleWriteChecks()
trackerWriteSessionChecks()
trackerDoorbellChecks()
trackerLiveChecks()
trackerOptionChecks()
epochChecks()
refusalChecks()
decisionAlertChecks()
evidenceOfferChecks()
evidenceCopyChecks()
artifactCopyChecks()
evidenceAuthorityChecks()
artifactIntegrityChecks()
artifactKindChecks()
artifactFileChecks()
artifactSizeChecks()
httpRedirectChecks()
socketChecks()
accountPolicyChecks()
overviewPolicyChecks()
accountSignInChecks()
accountGoogleChecks()
accountComputerChecks()
accountBindingChecks()
accountRequestChecks()
overviewRequestChecks()
accountReuseChecks()
accountHttpChecks()
print("\(flavor): \(passes) passed, \(failures) failed.")
exit(failures == 0 ? 0 : 1)
