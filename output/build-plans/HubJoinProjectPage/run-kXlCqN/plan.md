Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubJoinProjectPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Join Project Page | The complete approved page. | — | [View](./artboard-0.png) |
| Invitation card | Main page content section (e49/e50) that holds the join-by-invitation flow. It contains a signed-in notice showing ada@example.invalid and the rule that the invitation works once for the Google account it was made for, followed by the invitation code field and the join action. Sized about 520x216 on desktop, and it reflows to a full-width card on the phone design. | HubJoinProjectPage | [View](./main-0.png) |
| Invitation code field | Reusable form control (e52) with a visible 'Invitation code' label above a single text input (e53/e54). Takes the pasted or typed invitation code that is submitted by the join button. Sized about 480x64. | HubJoinProjectPage | [View](./main-1.png) |
| Join project button | Reusable primary action button (e56, inside e55) labeled 'Join project'. Submits the entered invitation code. Sized about 120x40 on desktop and full width (328x48) on the phone design. | HubJoinProjectPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Top-level heading element reading "Join a shared project" at the top of the main content area, rough size 1224x56 in the primary design and 360x32 in the phone design. | HubJoinProjectPage | new | — | [View](./shared-0.png) |
| Card frame | Box around the invitation content, rough size 520x216 in the primary design, sitting inside the 1224x264 section. It groups the signed-in note, the invitation code field and the join button. The phone design shows the same grouping at 360x248. | Invitation card | new | — | [View](./shared-1.png) |
| Text input | Single-line input element for the invitation code, rough size 480x40 in the primary design and 328x48 in the phone design. It sits under the visible "Invitation code" label. | Invitation code field | new | — | [View](./shared-2.png) |
| Action button | Button labelled "Join project", rough size 120x40 in the primary design and 328x48 in the phone design. It is the only button in the invitation content. | Join project button | new | — | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Browser invitation API | Sends an invitation code to the signed-in browser's project invitation endpoint and returns the joined project or a failure. | Join-by-code action | packages/hub/src/components/projects-sessions/invitation-form/browserProjects.ts | exists |
| Join-by-code action | Submits the normalized invitation code once, blocks repeat submits while a join is pending, and reports the joined project or the failure. | Join project button | NEW | new |
| Invitation code form state | Holds the entered invitation code and whether it is ready to submit. | Invitation code input, Join project button | NEW | new |
| Invitation code normalizer | Trims surrounding whitespace from the entered invitation code before it is checked or sent. | Invitation code form state | NEW | new |
| Signed-in account read | Supplies the browser session's signed-in account identity shown in the notice above the invitation code field. | Signed-in notice | packages/hub/src/routes/+layout.ts | exists |
