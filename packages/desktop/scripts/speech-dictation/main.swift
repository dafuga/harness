import Foundation

// Private stdout pipe, with typed events. End when the parent closes its pipe.
guard CommandLine.arguments.count == 2 else { exit(1) }
let language = CommandLine.arguments[1]
if language == "--probe" {
    let descriptionKeys = ["NSMicrophoneUsageDescription", "NSSpeechRecognitionUsageDescription"]
    let ready = descriptionKeys.allSatisfy { key in
        guard let text = Bundle.main.object(forInfoDictionaryKey: key) as? String else { return false }
        return !text.isEmpty
    }
    exit(ready ? 0 : 1)
}
DispatchQueue.global().async {
    _ = FileHandle.standardInput.readDataToEndOfFile()
    exit(0)
}
Task { @MainActor in
    let speech = AppleDictation()
    speech.start(language: language) { [speech] kind, value in
        if let bytes = try? JSONEncoder().encode(["kind": kind, "value": value ?? ""]) {
            FileHandle.standardOutput.write(bytes + Data([10]))
        }
        if kind == "ended" {
            speech.stop()
            exit(0)
        }
    }
}
dispatchMain()
