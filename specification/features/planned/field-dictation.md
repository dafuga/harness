# Field dictation

People can dictate into editable Harness fields on Hub, macOS and iPhone. The microphone belongs to its field and works with the keyboard. Starting it captures the field's selection. Partial transcripts replace each other at that selection. Stop leaves the recognized text in the draft. Dictation never submits the form, and a manual edit ends the session so later results cannot overwrite it.

## Acceptance

- Exercise chat, Other answers, search, and standard forms. Cover pointer and keyboard activation, a middle-of-text selection, partial and final results, cancellation, denied permissions and unavailable recognition.
- Use Web Speech on supported browsers and Apple on-device recognition in both native apps. Show a clear status and release the microphone when the field goes away or the app is backgrounded.
- Keep authentication codes out of speech capture. Omit controls for read-only, disabled and non-text fields.
- Use a test-injected recognizer with deterministic partial, final and error events. The fixture displays MOCK and makes zero microphone or provider calls. Production bundles have no setting that loads the fixture.
- Capture before and after screenshots for desktop, tablet and phone. Validate a real short utterance per platform, measure first partial and final latency, and report observed accuracy and cost alongside the release revisions.

## Provider comparison

| Provider               |                               Estimated cost to Harness | Quality and latency to check                                                        |
| ---------------------- | ------------------------------------------------------: | ----------------------------------------------------------------------------------- |
| Apple on-device Speech |                                                      $0 | Local partial results. Coverage and accuracy vary by language and installed assets. |
| Browser Web Speech     |                                                      $0 | Partial results where supported. The browser can route audio to its speech service. |
| OpenAI transcription   | $0.003 per minute at the published mini-transcribe rate | Deferred. A future evaluation can compare the same sample against the free paths.   |

The provider implementation follows [Apple's on-device recognition documentation](https://developer.apple.com/documentation/speech/sfspeechrecognizer/supportsondevicerecognition) and uses [OpenAI's published transcription pricing](https://platform.openai.com/pricing/) for the cost estimate.

A real native installation and test takes several minutes. Compare the free paths with one 15-second utterance per platform. These checks have a zero-dollar cap. Refresh fake provider events whenever the real adapter changes.
