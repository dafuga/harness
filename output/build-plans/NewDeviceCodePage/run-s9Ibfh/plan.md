Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| New Device Code Page | The complete approved page. | — | [View](./artboard-0.png) |
| Heading and account line | The page title 'Enter this code on your iPhone or Mac', with the account line 'Personal account' directly beneath it. | NewDeviceCodePage | [View](./main-0.png) |
| Pairing code | The six-digit code shown as '482 913' in a large, prominent block below the heading and account line. | NewDeviceCodePage | [View](./main-1.png) |
| Approval status and expiry | A single status row with a small leading icon, the message 'Waiting for approval from a trusted device…', and the countdown 'Code expires in 4:32'. | NewDeviceCodePage | [View](./main-2.png) |
| Get a new code button | A button labelled 'Get a new code' for requesting a replacement pairing code. | NewDeviceCodePage | [View](./main-3.png) |
| Instructions | A short paragraph telling the user to open Harness on a device they already use, which will ask them to type this code. | NewDeviceCodePage | [View](./main-4.png) |
| This device row | A row with the label 'This device' and the device name 'harbor-mbp-2 (MacBook Pro, macOS)'. | NewDeviceCodePage | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Framed box (bordered or filled surface) that wraps a block of content; here it is the box around the pairing code. | Pairing code card | reuse | CardFrame | [View](./shared-0.png) |
| Pairing code card | Specific card that shows the pairing code 482 913 as its only content. | Pairing code | new | — | [View](./shared-1.png) |
| Action button | Button with the visible label 'Get a new code'. | Get a new code button | reuse | TextButton | [View](./shared-2.png) |
| Label and value pair | Pairs the label 'This device' with the value 'harbor-mbp-2 (MacBook Pro, macOS)'. | This device row | reuse | LabelValuePair | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Pairing session store / API | Client store for the current pairing session: holds the code, its expiry, the requesting device and the personal account scope, and wraps the create and status calls. | Pairing section (e3), Account scope line (e5), Pairing code value (e7), This device row (e17) | NEW | new |
| Approval status polling source | Polls the pairing session while no trusted device has approved it, and reports approval or expiry back to the page. | Waiting status row (e8), Waiting status text (e13) | NEW | new |
| Regenerate pairing code action | Mutation that discards the current code, requests a fresh pairing session, and restarts the countdown and status polling. | Get a new code button (e15) | NEW | new |
| Code expiry countdown controller | Timer state that counts down from the code's expiry time, reports the remaining time, and marks the session expired when it reaches zero. | Code expiry text (e14), Waiting status row (e8) | NEW | new |
| Pairing code formatting helper | Pure helper that groups the six-digit code into two halves of three digits and formats remaining time as minutes and seconds. | Pairing code value (e7), Code expiry text (e14) | NEW | new |
| Pairing session endpoints | Server endpoints that issue a pairing session for the signed-in personal account with its code and expiry, and report whether a trusted device has approved it. | Pairing session store / API, Approval status polling source, Regenerate pairing code action | NEW | new |
| Pairing code generator | Generates the human-typed pairing code and derives its lookup key on the server. | Pairing session endpoints | packages/hub/src/services/verification-evidence/email-proof-service/authSecrets.ts | exists |
| Pairing handoff store | Conditional database operations that hold the one-time pairing handoff record for each pairing session. | Pairing session endpoints | packages/hub/src/routes/api/[...path]/d1-auth-store-adapter/d1OneTimeStores.ts | exists |
