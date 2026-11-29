import Foundation

@main
enum MacDictation {
    static func main() {
        guard CommandLine.arguments.count == 2 else { exit(64) }
        let speech = OnDeviceDictation()
        DispatchQueue.global().async {
            while let command = readLine() {
                if command == "stop" { DispatchQueue.main.async { speech.stop() } }
            }
            DispatchQueue.main.async { speech.cancel(); exit(0) }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 100) { speech.cancel(); exit(0) }
        speech.start(language: CommandLine.arguments[1]) { event in
            if let line = try? JSONEncoder().encode(event) {
                FileHandle.standardOutput.write(line + Data([10]))
            }
            if event["kind"] == "end" || event["kind"] == "error" { exit(0) }
        }
        RunLoop.main.run()
    }
}
