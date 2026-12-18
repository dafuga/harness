Polish item: tracker fj1qm2

# Explore & App Gaps (2026-12-18)

Captured from `https://hub-fmpprv.dafuga-harness.pages.dev/preview/` in dark mode at web (1440x900) and iPhone (390x844) with demo/sanitized data.

## Missing, broken, or unbuilt in Explore

- **Pages (88 listed, 0 of 88 verified)**
  - `HubTasksPage`, `HubSettingsPage`, and `HubVaultPage` are labeled `Built, not live` even though `/preview/tasks`, `/preview/settings`, and `/preview/vault` are running in Hub preview.
  - Main page thumbnails (`HubHomePage`, `HubTasksPage`, `HubProjectsPage`, `HubSettingsPage`, etc.) are light-mode captures of older layouts inside the dark-mode Explore shell; `HubTasksPage` preview does not match the current dark lanes UI.
  - 67 of 88 page preview `<img>` elements do not render on initial gallery load (`rj8sjk`, `esr7wm`).
  - Page detail views report `Source and change history are unpublished`, `Not verified yet · no tests declared`, and incomplete component links (e.g., `HubTasksPage` lists only `TaskCard`).
  - `HubTaskDetailPage` is listed as a separate `Live` page, whereas `/preview/tasks` opens task details in an inline drawer/sheet without a `/preview/tasks/<id>` route.
- **Components (484 listed; 439 in 5 groups, 45 ungrouped)**
  - Component thumbnails are largely missing or broken: 413 of 439 `<img>` elements fail to load on initial gallery load, and `TaskCard` detail renders a blank white screenshot box (`rj8sjk`).
  - Component detail pages lack declared contracts (e.g., `TaskCard` shows `No declared inputs`, `Outputs: Not described`, `No declared errors`, `No declared states`, `No dependencies recorded`, and unpublished source/history).
- **Factories (75 listed: 65 Hub operations, 10 Build pipeline)**
  - Only 7 of 75 are `Complete` (`ProjectDetailFactory`, `RemindersFactory`, `TaskDetailFactory`, `VaultRequestsFactory`, `BuildFactory`, `UIBuildFactory`, `UIPlanFactory`); 61 are `Design only` and 7 are partial/other (`zmjrc8`, `a554x1`).
  - 66 of 75 show `Used by: Not recorded`, so most factories are not linked to their consuming pages or components (`j9e7ka`).
  - 19 legacy page-shaped Hub factories (`HubPagesShellFactory`, `HubProjectsPageFactory`, `HubRemindersPageFactory`, `HubScheduledPageFactory`, etc.) remain listed as `Design only` pending retirement (`vjxg3f`).
- **Live Hub preview gaps**
  - Explore serves a static snapshot (`ddc2e6d`, updated 2026-12-17) rather than live project parts (`56jmw7`, `keszss`).
  - On iPhone 390px, floating `Chief` and `Feedback` buttons overlap bottom actions (`Other reply` on Tasks, `Connect` on Settings, lower cards in Explore; `x7t8pc`).
  - `Settings → Notifications` shows `Notification settings are unavailable right now`.
  - `/preview/tasks` intermittently shows `Could not read tasks on your computer` on initial load before host pairing settles, and the header shows `Quota unknown` until telemetry arrives.

## Designs: built or not

### Duet-style Tasks redesign & `parked/*` tags

- **Hub Tasks Duet redesign v2** — `q1snzk6qff` — **not built** (planned for mobile only; desktop keeps current design; deferred until `fj1qm2`). Branches: `origin/design/hub-tasks-duet-v2-6de6b138293f8cf09618b85ac806b4a76f585727`, tag `parked/hub-tasks-duet-v2`.
- **Hub Tasks Duet redesign v1** — `q1snzk6qff` — **not built** (superseded by v2). Branch: `origin/design/hub-tasks-duet-f8e4abb4c76bca640b9fe7624f060c1474e99025`, tag `parked/hub-tasks-duet-v1`.

### `origin/design/*` branches (76 total)

- `origin/design/6e31pb-project-pages` — **built in the app** (project counts + main pages grid live at `/preview/projects/harness`).
- `origin/design/feedback-widget-29137043e720234b1bf11f05b00479062c7bf4bf` — **built in the app** (`Feedback` floating widget live in Hub preview).
- `origin/design/2qzfje-needs-you-lanes-save`, `origin/design/ex5yh1-hub-drawn-pages`, `origin/design/sbk6ze-shared-palette-boards`, `origin/design/j8xn9q-redraws`, `origin/design/j8xn9q-missing-screens`, `origin/design/7cr1qc-project-gate-session-tiles` (`b422q5`, `qyfwza`) — **partly built** (core Hub preview shell, dark palette, Needs-you + task lanes, and main pages are live; remaining dialog/layout fixes tracked in `b422q5`).
- `origin/design/factory-commands`, `origin/design/factory-commands-approved`, `origin/design/ui-design-command-factory`, `origin/design/design-factory-v2`, `origin/design/plan-factory-ladder`, `origin/design/build-factory-ladder`, `origin/design/test-factory` (`a554x1`, `esr7wm`) — **partly built** (`BuildFactory`, `UIBuildFactory`, `UIPlanFactory` complete; `DesignFactory`, `PlanFactory`, `TestFactory` partial or still landing).
- Hub page redraws (16 branches: `hub-overview-page-*`, `hub-tasks-page-*`, `hub-projects-page-*`, `hub-reminders-page-*` ×5, `hub-plan-detail-page-*`, `hub-settings-page-redraw-*` ×2, `hub-xfeed-page-redraw-*` ×3, `project-gate-page-redraw-*`, `project-overview-page-redraw-*`) (`b422q5`, `qyfwza`) — **partly built** (main preview pages are live; some detail views and verification fixes remain in `b422q5`).
- Hub & Tracker dialog redraws (10 branches: `hub-add-session-dialog-redraw-*`, `hub-browser-viewer-dialog-redraw-*`, `hub-confirm-answer-dialog-redraw-*` ×2, `hub-linked-computer-dialog-redraw-*`, `hub-new-reminder-dialog-redraw-*`, `hub-other-answer-dialog-redraw-*`, `hub-work-dialog-redraw-*`, `tracker-inbox-detail-dialog-redraw-*`, `tracker-queued-writes-dialog-redraw-*`) (`b422q5`) — **partly built** (core task/answer/reminder dialogs exist; browser viewer and queued-writes polish pending).
- Vault & device pairing redraws (18 branches: `hub-connect-device-page-redraw-*` ×5, `phone-pairing-page-redraw-*`, `phone-access-dialog-redraw-*`, `vault-entries-page-redraw-*` ×3, `vault-settings-page-redraw-*` ×4, `vault-backup-dialog-redraw-*` ×2, `vault-pairing-dialog-redraw-*` ×2) (`b422q5`) — **partly built** (Vault requests/entries and pairing exist across Hub/iOS; Vault settings/backup dialogs and Hub preview wiring remain partial).
- Explorer & Desktop redraws (7 branches: `catalog-page-redraw-*`, `thread-page-redraw-*` ×2, `deploy-dialog-redraw-*`, `new-project-dialog-redraw-*`, `model-picker-dialog-redraw-*`, `revision-picker-dialog-redraw-*`) (`b422q5`, `keszss`) — **partly built** (built in Desktop/Reports; Hub Explore parity still in progress).
- Game Studio branches (8 branches: `game-checkpoint-studio`, `game-checkpoints-page-redraw-*` ×5, `game-mechanics-page-redraw-*`, `game-settings-page-redraw-*`) — **not built** in Hub preview.

### Design canvases in `main` (`designs/`, 95 canvases)

- **Hub main pages & shell** (`harness-hub`, `hub-pages`, `hub-pages-shell`, `hub-board`, `hub-home-agents`, `hub-home-projects-page`, `hub-needs-you-page`, `hub-plans-page`, `hub-scheduled-page`, `hub-settings-page`, `hub-settings-home-page`, `hub-tracker-overview-page`, `hub-about-page`, `hub-explorer-page`, `hub-designs-page`, `hub-members-page`, `hub-join-project-page`, `hub-xfeed-page`, `needs-you`, `lists`, `pages`, `personal`, `session-cards`) — **built / partly built** (core pages live in Hub preview; `hub-blockers-page`, `hub-inbox-layout-review`, and `task-subtasks` are partly built or superseded).
- **Hub & Tracker dialogs** (`hub-account-menu-dialog`, `hub-add-session`, `hub-add-session-dialog`, `hub-agents-dialog`, `hub-browser-viewer-dialog`, `hub-computer-detail-dialog`, `hub-confirm-answer`, `hub-confirm-answer-dialog`, `hub-invite-dialog`, `hub-linked-computer`, `hub-linked-computer-dialog`, `hub-new-project-dialog`, `hub-new-reminder-dialog`, `hub-notification-settings-dialog`, `hub-other-answer-dialog`, `hub-plan-detail-dialog`, `hub-plans-dialog`, `hub-projects-dialog`, `hub-scheduled-dialog`, `hub-view-spec-dialog`, `hub-work-dialog`, `tracker-inbox-detail-dialog`, `tracker-inbox-page`, `tracker-queued-writes-dialog`, `tracker-reminders-page`, `tracker-work-page`) — **partly built** (`b422q5`; notification settings dialog not built in preview).
- **Vault, devices & private browser** (`vault-entries`, `vault-entries-page`, `vault-requests-page`, `vault-settings-page`, `vault-add-login-dialog`, `vault-backup-dialog`, `vault-import-dialog`, `vault-pairing-dialog`, `vault-request-review-dialog`, `hub-connect-device-page`, `new-device-access-dialog`, `new-device-code-page`, `phone-access-dialog`, `phone-connection`, `phone-connection-dialog`, `phone-pairing-page`, `private-browser-viewer-page`, `private-browsers-page`, `private-takeover-dialog`) — **partly built** (pairing and Vault requests built; several Vault/private-browser dialogs partial in Hub preview).
- **Explorer, Desktop & Reports** (`agent-chat`, `catalog-page`, `deploy-dialog`, `entity-page`, `filter-dialog`, `model-picker-dialog`, `new-project-dialog`, `new-project-dialog-redraw`, `project-gate`, `project-gate-page`, `project-overview`, `project-overview-page`, `revision-picker-dialog`, `thread-page`) — **built / partly built** in Desktop & Reports; Hub Explore is partly built (`keszss`, `rj8sjk`).
- **Factories** (`factories`, `factory-commands`) — **partly built** (7 of 75 complete in Explore; `a554x1`, `zmjrc8`, `vjxg3f`).
- **Game Studio** (`game-checkpoints-page`, `game-mechanics-page`, `game-preview`, `game-preview-page`, `game-settings-page`, `game-studio`) — **not built** in Hub preview.

### Recent design & Explore tracker items

- `fj1qm2` — Polish factories, components, and Explore until the whole app is explorable in Harness (+ Duet mobile style) — **not built** (in progress, starts from this file).
- `q1snzk6qff` — Hub Tasks on mobile: Duet-style v2 — **not built** (blocked on `fj1qm2`).
- `b422q5` — Build every fix from the whole-app design review — **partly built** (blocked on browser verification).
- `qyfwza` — Design every other Hub page with approved inbox — **partly built** (superseded for now by `b422q5` / `q1snzk6qff`).
- `rj8sjk` — Explorer: a real picture for every page and component — **partly built**.
- `keszss` — Hub: project explorer pages — **partly built**.
- `esr7wm` — TestFactory: screenshot every state on every build — **partly built**.
- `j9e7ka` — UI plan generates per-component and per-page factory mapping — **partly built**.
- `zmjrc8` — One domain factory per area — **partly built**.
- `vjxg3f` — Retire the 19 page-shaped Hub factories — **not built**.
- `56jmw7` — Live source for project parts in Hub — **not built**.
- `x7t8pc` — Hub preview on phones: chat button covers bottom actions — **not built**.
