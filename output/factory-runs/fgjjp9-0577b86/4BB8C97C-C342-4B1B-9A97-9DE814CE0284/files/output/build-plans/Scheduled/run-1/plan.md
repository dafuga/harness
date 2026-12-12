# Build Plan: Scheduled

- Run: run-1
- Output Directory: output/build-plans/Scheduled/run-1
- Failure Policy: stop

## Sections

### 1. Scheduled runs and filters

Render the Scheduled heading, visible run count, and summary for upcoming runs in Lisbon, followed by All, Tracker, and Claude filters. Ground the section in main.ny, .ny-head, h1#ny-title, .hx-pill, .ny-summary, and .ny-filter. Use the existing scheduled page override through HubPersonalWorkspace in HubHome as specified by applicationScope.mount; preserve the entry, route, HubHomeDialogs, and HubHomeSchedule actions. Require a navigation check through the real entry. Filter only the visible upcoming runs by source; run values are illustrative.

### 2. Scheduled run cards

Render the visible runs as responsive cards in reading order, each showing its source, local Lisbon time, run title, recurrence, and Open chat action. Ground the section in ul.ny-grid, its li and article.hx-card.ny-tile elements, .ny-tile-head, .ny-meta, .ny-project, .ny-kind, h2.ny-q, .ny-recurrence, and button.ny-review. Reuse the existing schedule actions through HubHomeSchedule. The supplied data seam includes only visible runs and their source, action, recurrence, and local time; do not add runs, overdue status, or scheduling actions. Match the desktop, tablet, and phone card arrangements shown in the artboards.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| scheduled-overview | part | create-new | adapt — the approved board has a Scheduled tasks heading, count summary, and filters, while the plan changes the filters from Routines/One-off/Paused to All/Tracker/Claude and grounds the summary in visible upcoming runs in Lisbon. The overview crop passed. scheduled-run-tiles: replace — the approved board uses date-grouped rows with time, task, agent, recurrence/status; the plan uses responsive cards with source, local time, title, recurrence, and Open chat action. The run-tile crop passed. CardFrame: new — the approved board shows row/list styling and no shared card frame; the plan adds a shared frame for the replacement cards. Its crop passed. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- scheduled-overview: adapt — the approved board has a Scheduled tasks heading, count summary, and filters, while the plan changes the filters from Routines/One-off/Paused to All/Tracker/Claude and grounds the summary in visible upcoming runs in Lisbon. The overview crop passed. scheduled-run-tiles: replace — the approved board uses date-grouped rows with time, task, agent, recurrence/status; the plan uses responsive cards with source, local time, title, recurrence, and Open chat action. The run-tile crop passed. CardFrame: new — the approved board shows row/list styling and no shared card frame; the plan adds a shared frame for the replacement cards. Its crop passed.

## Shared Library Index (13)

- AttentionChip - packages/hub/src/built/components/shared-primitives/AttentionChip.svelte
- CardFrame - packages/hub/src/built/components/shared-primitives/CardFrame.svelte
- IconAction - packages/hub/src/built/components/shared-primitives/IconAction.svelte
- NewReminderButton - packages/hub/src/built/components/shared-primitives/NewReminderButton.svelte
- ReminderGroupCard - packages/hub/src/built/components/shared-primitives/ReminderGroupCard.svelte
- ReminderList - packages/hub/src/built/components/shared-primitives/ReminderList.svelte
- ReminderMetaTag - packages/hub/src/built/components/shared-primitives/ReminderMetaTag.svelte
- ReminderRow - packages/hub/src/built/components/shared-primitives/ReminderRow.svelte
- SectionHeading - packages/hub/src/built/components/shared-primitives/SectionHeading.svelte
- HubFrame - packages/hub/src/components/shared-primitives/HubFrame.svelte
- InviteAccept - packages/hub/src/components/shared-primitives/InviteAccept.svelte
- MembersPanel - packages/hub/src/components/shared-primitives/MembersPanel.svelte
- NativeApproval - packages/hub/src/components/shared-primitives/native-approval/NativeApproval.svelte

## Repo Modules Index (28)

- HubRemindersAttentionChips - packages/hub/src/built/components/planning-collaboration/HubRemindersAttentionChips.svelte
- HubRemindersHelperText - packages/hub/src/built/components/planning-collaboration/HubRemindersHelperText.svelte
- HubRemindersPageTitle - packages/hub/src/built/components/planning-collaboration/HubRemindersPageTitle.svelte
- HubRemindersPersonalReminders - packages/hub/src/built/components/planning-collaboration/HubRemindersPersonalReminders.svelte
- HubRemindersSummaryAndNewReminderAction - packages/hub/src/built/components/planning-collaboration/HubRemindersSummaryAndNewReminderAction.svelte
- HubRemindersWorkReminders - packages/hub/src/built/components/planning-collaboration/HubRemindersWorkReminders.svelte
- HubRemindersPage - packages/hub/src/built/pages/HubRemindersPage.svelte
- AccountMenu - packages/hub/src/components/accounts-access/AccountMenu.svelte
- LinkedComputers - packages/hub/src/components/accounts-access/LinkedComputers.svelte
- LoginPanel - packages/hub/src/components/accounts-access/login-panel/LoginPanel.svelte
- XfeedPanel - packages/hub/src/components/agents-providers/XfeedPanel.svelte
- HostedDesigns - packages/hub/src/components/planning-collaboration/HostedDesigns.svelte
- DeliveredFeatures - packages/hub/src/components/projects-sessions/DeliveredFeatures.svelte
- HostedWorkspace - packages/hub/src/components/projects-sessions/HostedWorkspace.svelte
- HubAgentDock - packages/hub/src/components/projects-sessions/HubAgentDock.svelte
- HubBuiltReminders - packages/hub/src/components/projects-sessions/HubBuiltReminders.svelte
- HubHome - packages/hub/src/components/projects-sessions/HubHome.svelte
- HubHomeNotificationSettings - packages/hub/src/components/projects-sessions/HubHomeNotificationSettings.svelte
- HubHomeNotifications - packages/hub/src/components/projects-sessions/HubHomeNotifications.svelte
- ProjectCreate - packages/hub/src/components/projects-sessions/ProjectCreate.svelte
- ProjectList - packages/hub/src/components/projects-sessions/ProjectList.svelte
- InvitationForm - packages/hub/src/components/projects-sessions/invitation-form/InvitationForm.svelte
- HomeDownload - packages/hub/src/components/public-site/HomeDownload.svelte
- HomeFeatures - packages/hub/src/components/public-site/HomeFeatures.svelte
- HomeHero - packages/hub/src/components/public-site/HomeHero.svelte
- HomePage - packages/hub/src/components/public-site/HomePage.svelte
- HomeSteps - packages/hub/src/components/public-site/HomeSteps.svelte
- EmailProofPanel - packages/hub/src/components/verification-evidence/EmailProofPanel.svelte

## Other Build Plans Considered (0)

- none

## Settlement Summary

- create-new: 1
- reuse-shared-library: 1

Application integration (pending)
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubScheduledPage.svelte
Use the scheduled page override through HubPersonalWorkspace in HubHome. Preserve HubHomeDialogs and HubHomeSchedule actions.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Only visible scheduled runs, their source, action, recurrence and local time in Lisbon.
Filter upcoming runs by All, Tracker or Claude routines
Gap — Do not add unavailable runs, overdue status or new scheduling actions.
