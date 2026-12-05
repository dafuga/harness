Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| New Device Code Page | The complete approved page. | — | [View](./artboard-0.png) |
| Page heading and account | Heading "Enter this code on your iPhone or Mac" with the "Personal account" label below it, identifying which account the code belongs to. | NewDeviceCodePage | [View](./main-0.png) |
| Pairing code | The large pairing code "482 913", shown as two groups of three digits, that the user types into the other device. | NewDeviceCodePage | [View](./main-1.png) |
| Approval status and expiry | Status line with a progress indicator and "Waiting for approval from a trusted device…", followed by the "Code expires in 4:32" countdown. | NewDeviceCodePage | [View](./main-2.png) |
| Get new code action | The "Get a new code" button that replaces the current pairing code. | NewDeviceCodePage | [View](./main-3.png) |
| Pairing instructions | Explanatory text: "Open Harness on a device you already use; it will ask you to type this code." | NewDeviceCodePage | [View](./main-4.png) |
| Requesting device | Row identifying the device requesting access: the "This device" label and the device name "harbor-mbp-2 (MacBook Pro, macOS)". | NewDeviceCodePage | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Main heading | The h1 reading "Enter this code on your iPhone or Mac", sized 448x32. It is the top heading of the page. | Page heading and account | new | — | [View](./shared-0.png) |
| Card frame | A box that wraps content, sized 640x120 in the approved primary design. It holds only the pairing code data element (482 913, 608x80) and has no text of its own. | Pairing code card | new | — | [View](./shared-1.png) |
| Pairing code card | A specific card made from the card frame. It shows the pairing code 482 913 inside a 640x120 box. | Pairing code | new | — | [View](./shared-2.png) |
| Device label and value pair | A single row, 640x40, with a label span "This device" (72x16) followed by a value span "harbor-mbp-2 (MacBook Pro, macOS)" (240x16). | Requesting device | new | — | [View](./shared-3.png) |
| Text button | A button labeled "Get a new code", sized 144x40. It is the only button on the page. | Get new code action | new | — | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Request display inputs | Receive the six-digit code as a string, accountLabel, deviceName, expiresAt, approval status and busy/error state from the host. Format the display without logging or persisting the code. | NewDeviceCodePage | NEW | new |
| Clock and refresh | Render remaining time using a clock that visual tests can fix. Call onRequestNewCode when the refresh control is activated. The host owns issuance, polling and approval. | NewDeviceCodePage | NEW | new |
| Synthetic visual fixture | Use deterministic local data and an in-memory refresh callback. Exercise waiting, expired and failed states in the existing visual fixture. No network, credentials or provider calls. Keep the fixture out of production entry points. | NewDeviceCodePage | NEW | new |
