import AVFoundation
import Foundation
import Speech

/// Shared by the Capacitor plugin and the bundled macOS speech helper. Call on the main queue.
final class OnDeviceDictation {
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var recognizer: SFSpeechRecognizer?
    private var generation = 0
    private var tapInstalled = false
    private var audioActive = false
    private var emit: (([String: String]) -> Void)?

    func start(language: String, emit: @escaping ([String: String]) -> Void) {
        cancel()
        self.emit = emit
        let id = generation
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)),
              recognizer.supportsOnDeviceRecognition else {
            return fail("On-device dictation is unavailable in this language.")
        }
        self.recognizer = recognizer
        authorizeDictation { [weak self] error in
            guard let self, self.generation == id else { return }
            if let error { self.fail(error) } else { self.listen(recognizer, id: id) }
        }
    }

    private func listen(_ recognizer: SFSpeechRecognizer, id: Int) {
        do {
            try openAudioSession()
            audioActive = true
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else {
                return fail("No microphone is available.")
            }
            let request = SFSpeechAudioBufferRecognitionRequest()
            request.requiresOnDeviceRecognition = true
            request.shouldReportPartialResults = true
            request.taskHint = .dictation
            self.request = request
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                request.append(buffer)
            }
            tapInstalled = true
            engine.prepare()
            try engine.start()
            emit?(["kind": "listening"])
            task = recognizer.recognitionTask(with: request) { [weak self] result, error in
                DispatchQueue.main.async {
                    guard let self, self.generation == id else { return }
                    if let result {
                        self.emit?(["kind": "text", "text": result.bestTranscription.formattedString])
                        if result.isFinal { self.complete(["kind": "end"]); return }
                    }
                    if error != nil { self.fail("Dictation ended before a final result.") }
                }
            }
        } catch {
            fail("Could not start the microphone.")
        }
    }

    func stop() {
        guard let request else { return complete(["kind": "end"]) }
        releaseInput()
        request.endAudio()
    }

    func cancel() {
        generation += 1
        releaseInput()
        request?.endAudio()
        task?.cancel()
        request = nil
        task = nil
        recognizer = nil
        emit = nil
        if audioActive { closeAudioSession(); audioActive = false }
    }

    private func releaseInput() {
        if engine.isRunning { engine.stop() }
        if tapInstalled { engine.inputNode.removeTap(onBus: 0); tapInstalled = false }
    }

    private func complete(_ event: [String: String]) {
        let notify = emit
        cancel()
        notify?(event)
    }

    private func fail(_ message: String) {
        complete(["kind": "error", "message": message])
    }
}
