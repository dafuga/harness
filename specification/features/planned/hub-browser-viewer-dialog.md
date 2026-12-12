---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Hub browser viewer dialog

Tracker item 885g9q (885g9qd895). Design only: no code changes in this item.
Related: qs1qgx (container browser viewer: nav controls), 78ceb9 (headless Google sign-in in the container browser).

## Purpose

When a Hub item links to a container browser session, Daniel opens it in a dialog. The dialog shows the remote screen and lets him navigate (back, forward, reload, go to a URL, close the session). It is a viewer for work an agent is doing, not a place to sign in or type credentials.

## Entry and exit

- Opened from a Hub item's "Open browser" action (button, not a link inside card text).
- Desktop and tablet: centred modal dialog, about 90% of the viewport width and height, capped at 1280 x 860 px.
- Phone: full-screen sheet with a close button in the top bar.
- Close with the X button, Escape, or the scrim (desktop). Closing does not end the remote session; a separate "End session" action does, behind a confirm step.
- Focus moves into the dialog on open and returns to the opener on close.

## Layout

1. Header (one row): title "Browser: <session label>", status chip, close X.
2. Toolbar (one row): Back, Forward, Reload, URL field (read-only display of the current page host and path), "Go" when the URL field is edited, Fullscreen, End session.
3. Viewer (the remote screen, letterboxed, keeps aspect ratio, scrolls inside the frame when smaller than the viewport).
4. Footer status line: last update time ("Updated 12s ago" when stale, "Live" when streaming), and the reason text when not live.

Spacing: 8 px between toolbar buttons, 12 px between toolbar and viewer, 16 px side gutter on phone. Buttons are 36 px tall on desktop, 44 px on phone (touch target).

## States

| State                | Chip           | Viewer                      | Footer text                                    |
| -------------------- | -------------- | --------------------------- | ---------------------------------------------- |
| Connecting           | Connecting     | Blank frame with spinner    | "Connecting to the browser"                    |
| Live                 | Live           | Remote screen               | "Live"                                         |
| Waiting for approval | Needs approval | Blank frame with the reason | "Approve the viewer on your phone to continue" |
| Paused               | Paused         | Last frame, dimmed          | "Paused. Resume to continue"                   |
| Ended                | Ended          | Last frame, dimmed          | "Session ended <time>"                         |
| Failed               | Failed         | Blank frame with the error  | Plain-English reason and a Retry button        |

Status labels describe the present (Daniel's rule: no "overdue" or "planned N hours ago"). Red is used only for Failed.

## Mock mode

When the session is simulated, the header shows a visible MOCK badge and the footer says "Simulated session". Logs and the done note must say MOCK as well.

## Safety rules (must hold in the design and the build)

- The dialog never shows cookies, storage, auth headers, or any credential field in the chrome. The URL field shows only host and path, never query strings or fragments that may carry tokens.
- The dialog has no clipboard, download, or "view source" action.
- Typing into the remote page happens only after the viewer is focused by a click on the viewer. Keyboard shortcuts for the Hub (for example, "n" for new item) are disabled while the viewer has focus.
- Sign-in pages are not run through this dialog. Sign-in goes through the Credential Vault script-only path; the dialog shows "Sign-in is handled by the Vault" when a sign-in page is detected, and does not offer to fill it.
- No screenshot, recording, or OCR is stored by the dialog. Evidence comes from the proof steps, not from this view.

## Navigation controls

- Back and Forward are disabled (with a reason tooltip) when there is no history in that direction.
- Reload shows a short spinner on the button until the next frame arrives.
- The URL field accepts only http and https; anything else is rejected with an inline message under the field: "Only web addresses can be opened."
- A navigation that takes more than about 150 ms shows the pressed state; a longer one shows the footer "Loading <host>".

## Links and text

- Any URL in the title, footer, or error text is a real link (new tab, rel="noopener noreferrer", wraps instead of overflowing).

## Accessibility and motion

- Every icon button has a text label (visible on desktop as a tooltip plus aria-label; on phone as a label beside the icon where space allows).
- The status chip is announced by a polite live region when it changes.
- Open and close use a 200 ms fade and scale; disabled under prefers-reduced-motion.
- Colour is never the only signal: state chips carry text.

## Proof for the build (for the implementing item, not this one)

- Unit test: the URL field rejects non-http schemes and strips query and fragment from the display.
- E2E at 1280, 768 and 390 px wide: open, navigate, close with Escape, focus returns to opener.
- Mock-mode test proving the MOCK badge shows and zero paid or live calls are made.
- Screenshots of each state in the table, inspected before proof is recorded (ui-polish-check).

## Out of scope

- Sign-in inside the dialog (Vault path only).
- Multi-tab browsing. One session per dialog.
- Recording or replaying sessions.

## Open questions for Daniel

None for this design. Build-time choices (exact viewer transport, fullscreen API support on iOS) belong to the implementing item.
