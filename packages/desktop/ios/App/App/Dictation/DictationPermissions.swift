import AVFoundation
import Foundation
import Speech

func authorizeDictation(_ complete: @escaping (String?) -> Void) {
    SFSpeechRecognizer.requestAuthorization { status in
        guard status == .authorized else {
            return DispatchQueue.main.async { complete("Allow Speech Recognition in Settings to dictate.") }
        }
        requestMicrophone { allowed in
            DispatchQueue.main.async {
                complete(allowed ? nil : "Allow microphone access in Settings to dictate.")
            }
        }
    }
}

private func requestMicrophone(_ done: @escaping (Bool) -> Void) {
    #if os(iOS)
    AVAudioSession.sharedInstance().requestRecordPermission(done)
    #else
    AVCaptureDevice.requestAccess(for: .audio, completionHandler: done)
    #endif
}

func openAudioSession() throws {
    #if os(iOS)
    let audio = AVAudioSession.sharedInstance()
    try audio.setCategory(.record, mode: .measurement)
    try audio.setActive(true)
    #endif
}

func closeAudioSession() {
    #if os(iOS)
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    #endif
}
