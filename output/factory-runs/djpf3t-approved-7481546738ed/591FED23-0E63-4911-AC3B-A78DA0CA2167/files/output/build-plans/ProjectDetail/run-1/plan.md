# Build Plan: ProjectDetail

- Run: run-1
- Output Directory: output/build-plans/ProjectDetail/run-1
- Failure Policy: stop

## Sections

### 1. Project identity and actions

Render the selected project’s display data: project mark, name, app count, and description. Include Back to Projects and Open project, using only their existing actions and authorized destinations. The DOM inventory shows the back link, identity, count pill, description, and project action before the tabs. Missing navigation seams must remain unavailable; verify Back to Projects and Open project through the real Projects entry.

### 2. Apps and change history

Show Apps and Change history tabs in the approved order. The Apps tab contains only authorized app summaries; each tile shows its supplied icon, name, platform, and existing Open action. Change history displays only supplied history. Do not invent unavailable history or app destinations. The DOM inventory grounds the tabs and app grid with article tiles and Open buttons; verify tab selection and app opening through the real Projects entry.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| HubFrame | shared | reuse-shared-library | unspecified | Found in shared library index as HubFrame; reuse shared library entry. |
| Project identity and actions — adapt | part | create-new | the approved board’s detail header establishes the selected project name, summary counts, and Open project action; the new plan adds a project mark and description and a Back to Projects action, which must use the existing Projects flow. Apps and change history — adapt: the approved board includes Apps and Change history as content cards, while the new plan presents them as tabs and limits content to authorized app summaries and supplied history. App tiles — adapt: the board lists apps with names and page/component counts; the new plan adds supplied icon, platform, and existing Open action, without inventing destinations. HubFrame — keep: the shared frame appears as a separate dependency in the new plan, and its vision-checked crop passed; it should frame the detail view without changing global shell behavior. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- Project identity and actions — adapt: the approved board’s detail header establishes the selected project name, summary counts, and Open project action; the new plan adds a project mark and description and a Back to Projects action, which must use the existing Projects flow. Apps and change history — adapt: the approved board includes Apps and Change history as content cards, while the new plan presents them as tabs and limits content to authorized app summaries and supplied history. App tiles — adapt: the board lists apps with names and page/component counts; the new plan adds supplied icon, platform, and existing Open action, without inventing destinations. HubFrame — keep: the shared frame appears as a separate dependency in the new plan, and its vision-checked crop passed; it should frame the detail view without changing global shell behavior.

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
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubProjectDetailPage.svelte
Preserve selected project from HubHomeDialogs and HubHomeProjects. Mount inside the existing Projects flow and coordinate the parent with Projects.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Only selected project display data, authorized app summaries and supplied change history.
Back to Projects
Open project
Select Apps or Change history
Open a listed app using its existing action
Gap — Unavailable history or destinations must stay unavailable. No new access.
