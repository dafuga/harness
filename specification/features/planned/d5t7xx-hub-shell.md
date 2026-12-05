---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Hub web viewport shell

The signed-in Work/Personal shell begins at the browser edges on desktop and phone. Desktop navigation spans the viewport height, while phones keep their bottom tabs. The main column retains its own content spacing. Home’s notification controls and connection status sit in the shell’s top bar. The Agents launcher gets its own strip above the phone tabs and stays clear of the scrollable page.

The existing `hub-home` dock scenario will verify shell and navigation geometry in all eight destinations at desktop, tablet and phone sizes. The notification and live-overview scenarios will check status placement and retain their behavior assertions. Local browser runs use existing deterministic fixtures for account, project and agent data and make zero paid calls. A real read-only browser pass takes roughly 2–3 minutes across both widths, incurs no paid calls and requires an approved signed-in session. It exercises navigation only.
