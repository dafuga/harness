# Build Plan: Plans

- Run: run-1
- Output Directory: output/build-plans/Plans/run-1
- Failure Policy: stop

## Sections

### 1. Plans heading and summary

Render the Plans heading, count pill, and supplied summary above the plan grid, matching the approved desktop, tablet, and phone layouts. Use the existing page elements represented by main.ny, .ny-head, h1#ny-title, .hx-pill, and p.ny-summary. HubPlansPage mounts through the existing HubHome entry using the plans page override through HubPersonalWorkspace; preserve HubHomeDialogs and HubHomePlans actions. Require a navigation check through the real entry. Missing seam: the supplied data does not specify progress when it is unavailable; do not infer it.

### 2. Plan progress tiles

Render the plan cards in the supplied order in a responsive grid: Harness, Nudge, Harbor, and Fluora are illustrative artboard values, not fixed content. Each tile shows the supplied plan display label, status, step count, accurate progress, and summary where supplied, with the existing steps action opening that plan's existing steps view. Ground the section in ul.ny-grid, article.hx-card.ny-tile, .ny-tile-head, .ny-meta, .ny-state, .ny-progress-row, .ny-progress, and button.ny-review. Keep status and progress presentation aligned with the approved artboards across desktop, tablet, and phone. Missing seam: no approval or plan-edit action is supplied; preserve only the existing steps action, and do not invent progress when unavailable.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| plans-overview — adapt | part | create-new | the approved board has a Plans dialog heading, summary, and status filters; the new plan keeps the heading and supplied summary but uses the page layout’s count pill and grid. Plan progress tiles — adapt: the approved desktop and phone crops show status, progress, and steps within each plan card; the new tiles retain those elements while using supplied labels, summaries, step counts, accurate progress, and the existing steps action. CardFrame — keep: the approved board uses framed cards, consistent with the shared card-frame role. Existing entry and actions — keep: mount through HubPersonalWorkspace in HubHome and preserve HubHomeDialogs and HubHomePlans actions, as required by the supplied constraints. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- plans-overview — adapt: the approved board has a Plans dialog heading, summary, and status filters; the new plan keeps the heading and supplied summary but uses the page layout’s count pill and grid. Plan progress tiles — adapt: the approved desktop and phone crops show status, progress, and steps within each plan card; the new tiles retain those elements while using supplied labels, summaries, step counts, accurate progress, and the existing steps action. CardFrame — keep: the approved board uses framed cards, consistent with the shared card-frame role. Existing entry and actions — keep: mount through HubPersonalWorkspace in HubHome and preserve HubHomeDialogs and HubHomePlans actions, as required by the supplied constraints.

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
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubPlansPage.svelte
Use the plans page override through HubPersonalWorkspace in HubHome. Preserve HubHomeDialogs and HubHomePlans actions.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Current project plan display labels, status, supplied summary, step counts and accurate progress.
Open existing steps view for a plan
Gap — Unknown progress is unavailable. No approvals or plan edits here.
