import AVFoundation
import Foundation
import Speech

/// A single local recognition session. The renderer receives text and status, never audio.
@MainActor
final class AppleDictation {
    typealias Update = (_ kind: String, _ value: String?) -> Void

    private let engine = AVAudioEngine()
    private var recognizer: SFSpeechRecognizer?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var update: Update?
    private var session = UUID()
    #if os(iOS)
    private var previousAudio: (
        category: AVAudioSession.Category,
        mode: AVAudioSession.Mode,
        options: AVAudioSession.CategoryOptions
    )?
    #endif

    func start(language: String, update: @escaping Update) {
        stop()
        self.update = update
        let attempt = session
        Task {
            guard attempt == session else { return }
            guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)),
                  recognizer.supportsOnDeviceRecognition, recognizer.isAvailable else {
                finish("On-device dictation is unavailable for this language.")
                return
            }
            let allowed = await authorize(attempt: attempt)
            guard attempt == session else { return }
            guard allowed else {
                finish("Allow microphone and speech recognition access to use dictation.")
                return
            }
            begin(recognizer, attempt: attempt)
        }
    }

    func stop() {
        session = UUID()
        if request != nil {
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
            request?.endAudio()
            request = nil
        }
        task?.cancel()
        task = nil
        recognizer = nil
    #if os(iOS)
        restoreAudioSession()
    #endif
        update = nil
    }

    private func authorize(attempt: UUID) async -> Bool {
        // The keys are required for the OS to present its permissions UI safely.
        guard Bundle.main.object(forInfoDictionaryKey: "NSSpeechRecognitionUsageDescription") != nil,
              Bundle.main.object(forInfoDictionaryKey: "NSMicrophoneUsageDescription") != nil else {
            return false
        }
        let speech = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
        }
        guard speech == .authorized, attempt == session else { return false }
        return await AVCaptureDevice.requestAccess(for: .audio)
    }
}

extension AppleDictation {
    private func begin(_ recognizer: SFSpeechRecognizer, attempt: UUID) {
        do {
        #if os(iOS)
            let audio = AVAudioSession.sharedInstance()
            previousAudio = (audio.category, audio.mode, audio.categoryOptions)
            try audio.setCategory(.record, mode: .measurement, options: [])
            try audio.setActive(true)
        #endif
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else {
                finish("The microphone is unavailable.")
                return
            }
            let request = SFSpeechAudioBufferRecognitionRequest()
            request.requiresOnDeviceRecognition = true
            request.shouldReportPartialResults = true
            self.recognizer = recognizer
            self.request = request
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                request.append(buffer)
            }
            engine.prepare()
            try engine.start()
            update?("started", nil)
            task = recognizer.recognitionTask(with: request) { [weak self] result, error in
                self?.receive(result, failed: error != nil, attempt: attempt)
            }
        } catch {
            finish("Could not start dictation. Check microphone access.")
        }
    }

    private nonisolated func receive(_ result: SFSpeechRecognitionResult?, failed: Bool, attempt: UUID) {
        let transcript = result?.bestTranscription.formattedString
        let final = result?.isFinal == true
        DispatchQueue.main.async { [weak self] in
            guard let self, self.session == attempt else { return }
            if let transcript { self.update?("result", transcript) }
            if final { self.finish() }
            else if failed { self.finish("Dictation ended. You can keep typing.") }
        }
    }

    #if os(iOS)
    private func restoreAudioSession() {
        guard let previousAudio else { return }
        self.previousAudio = nil
        let audio = AVAudioSession.sharedInstance()
        try? audio.setActive(false, options: .notifyOthersOnDeactivation)
        try? audio.setCategory(previousAudio.category, mode: previousAudio.mode, options: previousAudio.options)
    }
    #endif

    private func finish(_ message: String? = nil) {
        let listener = update
        stop()
        listener?("ended", message)
    }
}
