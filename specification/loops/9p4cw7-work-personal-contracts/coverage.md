# PR #632 Contract Coverage & Module Plan (9p4cw7)

- **Source design**: `dafuga/harness` `main` `6aacfd17f6` (PR #632): `designs/personal/*.html` (29 artboards, `canvas.json`) + `specification/features/planned/hub-personal.md`
- **Contract author & reviewer**: Gemini 4 Neon exclusively (zero Opus/Sonnet used for contracts)
- **Module builders**: Claude Haiku (`claude-haiku-5-5:high`), one child Tracker item per module batch
- **Design rules**: `design-patterns` (never a form inside a list card; smooth fade-out; clickable links; present-tense status, never "overdue Nh"; option grids), `ui-polish-check` (spacing via `--hx-space-*` tokens, labels match data, human numbers, desktop + 390px phone light/dark), `mock-mode` first.

## Mock-Mode Planner Checklist

1. **Cost of one real end-to-end test**: 15–25 minutes (real Mac message read + approval + send + delivery receipt verification), $0 messaging fees (iMessage/Gmail) or small SMS fee; slow and interactive.
2. **Mock switch & production guard**: `HARNESS_PERSONAL_MOCK=1` (server/CLI/build-time) and `?personalMock=1` (dev/test browser only when enabled by server mock flag). Production guard refuses enabling mock mode whenever `NODE_ENV === 'production'` or a production Hub binding (`HARNESS_HUB_ENV=production` / live production origin) is active; covered by an automated test that asserts throw/refusal.
3. **Adapters & fixtures**: Behind `PersonalToolReadPort` and `PersonalSendPort` interfaces — deterministic, network-free fixtures:
   - 2 people (`Dad`, `Uncle Henri`) + 2 personal area agents (`Family` following 3 people, `Chores` following 0) + 5 work agents (`Chief of Staff`, `Atlas`, `Birch`, `Cedar`, `Delta`)
   - 1 chess game (`Dad` played `3…Bf5` on iMessage, 8×8 board FEN + last-move highlight, replying `Nf3` generates an editable Send card)
   - 1 reply-ready task (`Reply to Camille about the January visit` via `Family` agent) + 1 email thread (`Garage Lemaire`)
   - 1 confirmed failed delivery (`Not sent: your Mac was offline. Nothing was delivered.`, enabling `Try again` + `Discard`)
   - Calendar/reminders fixture spanning Work + Personal due now, today, and upcoming month dates
4. **Mock vs live proof**: All unit tests, Playwright E2E, desktop/phone light/dark screenshot matrices against the 29 PR #632 artboards, and Haiku module iterations run in mock mode (`MOCK` badge visible in UI, `MOCK` prefix in server logs, automated test proving zero real sends and zero real reads). One real-path release check stays behind `HARNESS_PERSONAL_REAL_CHECK=1` restricted strictly to the owner's own address (spend cap $0.05).
5. **Fixture refresh owner**: Coordinator (`9p4cw7` / Hub Personal owner) refreshes deterministic mock fixtures whenever `TrackerOutgoingDraftService` or real channel adapter schemas change.

## Contract Coverage Matrix (HAVE / REPAIRED / NEW)

### 1. HAVE — Existing Review-Complete Contracts (9 units, ready for reuse)

| Unit ID                                                | Source / Wave                        | Covers in PR #632                                                                                       |
| ------------------------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `service.projects-sessions-tracker-outgoing-draft`     | `wave-1` (review-complete, 6 states) | Durable revision-bound outgoing draft creation, edit, discard, single-send reservation, receipt storage |
| `repository.projects-sessions-tracker-outgoing-draft`  | `wave-4` (review-complete, 7 states) | SQLite persistence for outgoing drafts and receipts                                                     |
| `adapter.projects-sessions-tracker-gmail-send`         | `wave-2` (review-complete, 8 states) | Gmail delivery adapter behind `PersonalSendPort`                                                        |
| `adapter.projects-sessions-tracker-sms-send`           | `wave-2` (review-complete, 8 states) | Twilio SMS delivery adapter behind `PersonalSendPort`                                                   |
| `adapter.projects-sessions-tracker-outgoing-driver`    | `wave-2` (review-complete, 7 states) | Executable driver adapter for iMessage / Telegram / post                                                |
| `adapter.agents-providers-slack`                       | `wave-2` (review-complete, 7 states) | Slack channel posting/routing adapter                                                                   |
| `adapter.agents-providers-slack-history`               | `wave-2` (review-complete, 8 states) | Slack message read adapter                                                                              |
| `function.agents-providers-mock-mode-planning-rule`    | `wave-4` (review-complete, 4 states) | Mock-mode planning enforcement                                                                          |
| `adapter.agents-providers-tracker-provider-preference` | `wave-2` (review-complete, 4 states) | Preference persistence pattern                                                                          |

### 2. REPAIRED — Existing Partial/Pre-PR632 Contracts Upgraded by Gemini 4 Neon (6 units)

| Unit ID                                                                     | Previous Status                                        | PR #632 Repair Summary                                                                                                                                                                  | Batch |
| --------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `reports.component.projects-sessions-hub-home-hub-home-outgoing-draft-card` | `wave-7` unreviewed (1 state, modal Edit button)       | Upgraded to in-place editable Send card (8 states, Undo changes, Edited by you, See agent's draft, Sent/Discarded/Not sent receipts, list-card 3-line summary mode without inline form) | F     |
| `reports.component.projects-sessions-hub-home-hub-home-agents-section`      | `wave-7` unreviewed (4 states, had "Open chat" button) | Removed "Open chat" button; whole card is single link with chevron arrow + hover/pressed/focus states, Work/Personal area tag in Both, people/personal agents, Add agent button         | E     |
| `reports.function.projects-sessions-hub-home-hub-home-board-view`           | `wave-6` unreviewed (4 states, no scope or replies)    | Added `HubScope` filtering (`work`/`personal`/`both`), area-aware counts, reply-ready tasks in Needs you, Work/Personal metadata per card                                               | C     |
| `reports.component.projects-sessions-hub-home-hub-home-board-detail`        | `wave-7` unreviewed (1 state, no reply task view)      | Added Reply task detail routing (received message, link to agent chat, embedded in-place editable Send card, history timeline, fade-out close on Send/Discard)                          | C     |
| `reports.component.projects-sessions-hub-home-hub-dock-chat`                | `wave-7` unreviewed (3 states, text only)              | Added inline 8×8 chess board messages, embedded editable Send cards synchronized with reply tasks, and header metadata (`Follows <person> · N tools`)                                   | F     |
| `hub.endpoint.projects-sessions-api-outgoing-drafts`                        | `wave-6` unreviewed (2 states, live gateway only)      | Added `HARNESS_PERSONAL_MOCK=1` mock-adapter delegation with production guard, original-draft preservation on edit, and reply-task status synchronization                               | A     |

### 3. NEW — Missing Contracts Authored by Gemini 4 Neon (17 units)

| Batch | Unit ID                                                               | Planned File(s)                                                                                              | PR #632 Artboards Covered                                                                                                                         |
| ----- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| A     | `function.projects-sessions-personal-mock-guard`                      | `src/utils/projects-sessions/personalMockGuard.ts`                                                           | Mock mode switch, production refusal guard, `MOCK` log helper                                                                                     |
| A     | `adapter.projects-sessions-personal-mock-store`                       | `packages/hub/src/lib/projects-sessions/personalMockStore.ts`, `personalMockFixtures.ts`                     | Deterministic fixtures (Dad chess, Camille reply, Garage email, failed delivery, calendar, agents, channels, tools) + zero-real-calls guard       |
| A     | `hub.endpoint.api-hub-personal`                                       | `packages/hub/src/routes/api/hub-personal/+server.ts`, `personalApiHandlers.ts`                              | Scope preference, agent/tool/channel CRUD, chess reply -> Send card, synchronized draft edit/send/discard                                         |
| B     | `reports.function.projects-sessions-hub-home-hub-scope`               | `packages/reports/src/lib/projects-sessions/hub-home/hubScope.ts`                                            | `ScopeSwitch.html` — pure filtering, area tags in Both only, counts, default area resolver, persistence                                           |
| B     | `reports.component.projects-sessions-hub-home-hub-scope-switch`       | `packages/reports/src/components/projects-sessions/hub-home/HubScopeSwitch.svelte`, `HubAreaTag.svelte`      | `ScopeSwitch.html`, all 4 scoped pages (web/Mac/iPhone)                                                                                           |
| B     | `reports.component.projects-sessions-hub-home-hub-pages-shell`        | `packages/reports/src/components/projects-sessions/hub-home/HubPagesShell.svelte`, `HubHomeDashboard.svelte` | `HomeDesktop.html`, `HomePhone.html`, sidebar + iPhone tab bar + always-both top alerts + MOCK badge                                              |
| C     | `reports.function.projects-sessions-hub-home-hub-reply-tasks`         | `packages/reports/src/components/projects-sessions/hub-home/hubReplyTasks.ts`                                | `BoardDesktop.html`, `BoardPersonalDesktop.html`, `BoardPhone.html` — 3-line summary fit check (`Send` vs `Open`), area filtering, fade-out state |
| C     | `reports.component.projects-sessions-hub-home-hub-reply-detail`       | `packages/reports/src/components/projects-sessions/hub-home/HubReplyDetail.svelte`                           | `ReplyItemDesktop.html`, `ReplyItemSentDesktop.html`, `ReplyItemPhone.html`, `ReplyItemSentPhone.html`                                            |
| D     | `reports.function.projects-sessions-hub-home-hub-calendar-model`      | `packages/reports/src/lib/projects-sessions/hub-home/hubCalendarModel.ts`                                    | `CalendarDesktop.html`, `CalendarPhone.html` — month grid + 7-day phone strip + reminders & task due dates + Due now labels                       |
| D     | `reports.component.projects-sessions-hub-home-hub-calendar-page`      | `packages/reports/src/components/projects-sessions/hub-home/HubCalendarPage.svelte`                          | `CalendarDesktop.html`, `CalendarPhone.html` — Month/List view, selected day panel, New reminder modal                                            |
| E     | `reports.component.projects-sessions-hub-home-hub-agent-card`         | `packages/reports/src/components/projects-sessions/hub-home/HubAgentCard.svelte`                             | `AgentsDesktop.html`, `AgentsPersonalDesktop.html`, `AgentsMac.html`, `AgentsPhone.html`, `AgentCardStates.html`                                  |
| E     | `reports.component.projects-sessions-hub-home-hub-new-agent-dialog`   | `packages/reports/src/components/projects-sessions/hub-home/HubNewAgentDialog.svelte`                        | `NewAgentDesktop.html`, `NewAgentPhone.html`                                                                                                      |
| E     | `reports.component.projects-sessions-hub-home-hub-agent-detail-page`  | `packages/reports/src/components/projects-sessions/hub-home/HubAgentDetailPage.svelte`                       | `AgentToolsDesktop.html`, `AgentToolsPhone.html`                                                                                                  |
| E     | `reports.component.projects-sessions-hub-home-hub-add-tool-dialog`    | `packages/reports/src/components/projects-sessions/hub-home/HubAddToolDialog.svelte`                         | `AddToolDesktop.html`                                                                                                                             |
| E     | `reports.component.projects-sessions-hub-home-hub-add-channel-dialog` | `packages/reports/src/components/projects-sessions/hub-home/HubAddChannelDialog.svelte`                      | `AddChannelDesktop.html`                                                                                                                          |
| F     | `reports.function.projects-sessions-hub-home-hub-send-card-state`     | `packages/reports/src/components/projects-sessions/hub-home/hubSendCardState.ts`                             | `SendCardStates.html` — 8-state machine, Undo changes, original draft comparison, double-send lock                                                |
| F     | `reports.component.projects-sessions-hub-home-hub-chess-board`        | `packages/reports/src/components/projects-sessions/hub-home/HubChessBoard.svelte`                            | `ChatDesktop.html`, `ChatMac.html`, `ChatPhone.html`, `ChatEditPhone.html`, `ChatEditedDesktop.html`                                              |

## PR #632 29-Artboard Traceability

Every single artboard in `designs/personal/canvas.json` (29/29) maps to explicit contracts above:

- `ScopeSwitch`: B (`hub-scope`, `hub-scope-switch`)
- `HomeDesktop`, `HomePhone`: B (`hub-pages-shell`, `HubHomeDashboard`)
- `BoardDesktop`, `BoardPersonalDesktop`, `BoardPhone`: B + C (`hub-home-board-view`, `hub-reply-tasks`)
- `ReplyItemDesktop`, `ReplyItemSentDesktop`, `ReplyItemPhone`, `ReplyItemSentPhone`: C + F (`hub-reply-detail`, `hub-home-outgoing-draft-card`)
- `CalendarDesktop`, `CalendarPhone`: D (`hub-calendar-model`, `hub-calendar-page`)
- `AgentsDesktop`, `AgentsPersonalDesktop`, `AgentsMac`, `AgentsPhone`, `AgentCardStates`: E (`hub-home-agents-section`, `hub-agent-card`)
- `NewAgentDesktop`, `NewAgentPhone`: E (`hub-new-agent-dialog`)
- `AgentToolsDesktop`, `AgentToolsPhone`: E (`hub-agent-detail-page`)
- `AddToolDesktop`, `AddChannelDesktop`: E (`hub-add-tool-dialog`, `hub-add-channel-dialog`)
- `ChatDesktop`, `ChatEditedDesktop`, `ChatMac`, `ChatPhone`, `ChatEditPhone`, `SendCardStates`: F (`hub-dock-chat`, `hub-send-card-state`, `hub-home-outgoing-draft-card`, `hub-chess-board`)

## Haiku Module Batch Execution Order (Disjoint File Claims)

All 6 module batches have **zero overlapping files** with each other AND **zero overlap** with active claims by `pbxsvb`, `8n34tw`, and `p6m021`:

- **Batch A** (`personal-mock-mode`): `src/utils/projects-sessions/personalMockGuard*`, `packages/hub/src/lib/projects-sessions/personalMock*`, `packages/hub/src/routes/api/hub-personal/*` + unit tests
- **Batch B** (`hub-scope-shell`): `packages/reports/src/lib/projects-sessions/hub-home/hubScope*`, `HubScopeSwitch.svelte`, `HubAreaTag.svelte`, `HubPagesShell.svelte`, `HubHomeDashboard.svelte`, `packages/reports/src/lib/styles/hub-home/personal-shell.css` + unit tests
- **Batch C** (`hub-board-replies`): `hubReplyTasks*`, `HubReplyDetail.svelte`, `packages/reports/src/lib/styles/hub-home/personal-replies.css` + unit tests
- **Batch D** (`hub-calendar`): `hubCalendarModel*`, `HubCalendarPage.svelte`, `packages/reports/src/lib/styles/hub-home/personal-calendar.css` + unit tests
- **Batch E** (`hub-agents-personal`): `HubAgentCard.svelte`, `HubNewAgentDialog.svelte`, `HubAgentDetailPage.svelte`, `HubAddToolDialog.svelte`, `HubAddChannelDialog.svelte`, `personalAgents.types.ts`, `packages/reports/src/lib/styles/hub-home/personal-agents.css` + unit tests
- **Batch F** (`hub-send-card-chess`): `hubSendCardState*`, `HubSendCard.svelte`, `HubChessBoard.svelte`, `packages/reports/src/lib/styles/hub-home/personal-send-chess.css` + unit tests
- **Coordinator Assembly (`9p4cw7`)**: Wires Batches A–F into `HubHome.svelte`, `HubAgentDock.svelte`, `HubDockChat.svelte`, `HubHomeBoard.svelte`, `HubHomeBoardDetail.svelte`, `HubHomeAgentsSection.svelte`, `HubHomeOutgoingDraftCard.svelte`, `DesktopHome.svelte`, and `NativeHomeShell.svelte`; runs full verification, side-by-side screenshot proof, landing, web deploy, then Mac + iPhone (`devicectl`).
