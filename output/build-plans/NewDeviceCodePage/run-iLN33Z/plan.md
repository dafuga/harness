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
| Device pairing session store | Holds the current pairing code, its expiry deadline, the waiting state, and the requesting device name, and exposes the reissue action that replaces the code. | NewDeviceCodePage code display, NewDeviceCodePage status line, NewDeviceCodePage expiry line, NewDeviceCodePage device row, NewDeviceCodePage get-new-code action | NEW | new |
| Pairing API client | Calls the pairing endpoints to issue a new code, read the current pairing record, and reissue an expired code for the signed-in account. | Device pairing session store | NEW | new |
| Approval wait and expiry controller | Polls the pending pairing for approval, moves the store to approved or expired, and stops polling when the page leaves or the code expires. | Device pairing session store | NEW | new |
| Code and countdown formatting helper | Pure helpers that group the digits of the pairing code into two halves, format the remaining time as minutes and seconds, and report when the code has expired. | NewDeviceCodePage code display, NewDeviceCodePage expiry line, Approval wait and expiry controller | NEW | new |
| Pairing code issuance | Generates the human-entered pairing code that the other device types into Harness. | Pairing API client | packages/hub/src/services/native-handoff-service/authSecrets.ts | exists |
| Native handoff one-time store | Provides the conditional database operations that create and read the pending native handoff record used to match the approval. | Pairing API client, Approval wait and expiry controller | packages/hub/src/utils/networking-security/d1OneTimeStores.ts | exists |
| Signed-in account context | Supplies the signed-in personal account so the page can show which account the code belongs to. | NewDeviceCodePage account label | packages/hub/src/lib/stores/projects-sessions/session.svelte.ts | exists |
