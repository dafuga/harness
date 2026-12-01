---
status: planned
---

# Speech-to-text in Harness writing fields

A microphone beside the editable text starts dictation after a tap. Live recognition inserts at the current selection and revises only its own transcript. A second tap, manual edits, submission, field removal or starting dictation in another field releases the microphone. Existing send and confirmation actions remain explicit.

Use the same control for Hub messages, written answers, outgoing drafts, project and invitation forms, and session names. Mac and iPhone use it for chat, Tracker notes and search, and game authoring. Explorer catalog, entity, revision and evidence searches also support dictation. Keep existing field limits. A 44 px microphone target, visible listening state, accessible action name and quiet status work at desktop, tablet and phone widths.

Hub uses the browser's on-device Speech Recognition API. Apple apps use local Apple Speech. When the recognizer, locale, microphone or permission is unavailable, keep the field editable and report the reason. Do not start a provider fallback until a real device or supported browser proves it is needed and the destination is approved.

## Mock mode first

One manual real-path check takes about 45–90 seconds per platform and costs $0. The browser fixtures install a deterministic recognizer at the existing browser API boundary. A test-only switch selects simulated partial, final and denied results, shows a MOCK badge in the walkthrough and logs MOCK without transcript text. Production code has no mock selector and no paid speech client. Tests assert that the dictation flow makes no network calls.

Run the existing Hub message and native Tracker choice tests with the simulated recognizer by default for dictation cases. Capture the edited draft and the original explicit send action. Real-path release proof requires an explicit operator-run device check, with a $0 spend cap. Platforms owns fixture updates for browser and Apple Speech API changes.
