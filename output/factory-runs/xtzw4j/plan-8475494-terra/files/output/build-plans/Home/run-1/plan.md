# Build Plan: Home

- Run: run-1
- Output Directory: output/build-plans/Home/run-1
- Failure Policy: stop

## Sections

### 1. Home dashboard

Show the Home heading and summary, followed by the Work and Personal scope selector. Present a list of four action cards in order: Inbox / Needs you, Blocked, In progress, and Agents, each with its count and associated action. Follow the cards with the linked-computers and quota status and the Chief of Staff chat control. Arrange cards in four columns on desktop and two columns on tablet and phone. Preserve accessible selection, list and button semantics, and handle empty, loading and error states when applicable. The surrounding header and responsive navigation are page shell elements.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| Page shell and Home heading | part | create-new | keep. The approved desktop and phone boards already have a Home heading and responsive navigation; the plan retains these as shell elements. Work and Personal scope selector: new. Neither approved board shows a scope selector. Action cards: adapt. The approved boards show summary tiles for Needs you, Blocked and In progress; the plan turns these into action cards and adds Agents as the fourth card. The home-dashboard desktop crop passed vision checking. CardFrame: adapt. The approved board uses bordered, rounded surfaces for dashboard tiles and panels; the plan specifies a shared frame for the action cards, and its desktop crop passed vision checking. Linked-computers and quota status: adapt. Both approved boards include Computers and Quota summary tiles; the plan moves these into a status area after the action cards. Chief of Staff chat control: new. Neither approved board shows this control. Existing detail panels and explanatory note: replace. The desktop board shows Needs you, Blocked, Reminders due and Computers panels and a dashboard note; the new plan instead specifies action cards, status and chat. Responsive layout and states: adapt. The approved boards use six desktop summary columns and two phone columns; the plan calls for four action-card columns on desktop and two on tablet and phone, with accessible semantics and applicable empty, loading and error states. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- Page shell and Home heading: keep. The approved desktop and phone boards already have a Home heading and responsive navigation; the plan retains these as shell elements. Work and Personal scope selector: new. Neither approved board shows a scope selector. Action cards: adapt. The approved boards show summary tiles for Needs you, Blocked and In progress; the plan turns these into action cards and adds Agents as the fourth card. The home-dashboard desktop crop passed vision checking. CardFrame: adapt. The approved board uses bordered, rounded surfaces for dashboard tiles and panels; the plan specifies a shared frame for the action cards, and its desktop crop passed vision checking. Linked-computers and quota status: adapt. Both approved boards include Computers and Quota summary tiles; the plan moves these into a status area after the action cards. Chief of Staff chat control: new. Neither approved board shows this control. Existing detail panels and explanatory note: replace. The desktop board shows Needs you, Blocked, Reminders due and Computers panels and a dashboard note; the new plan instead specifies action cards, status and chat. Responsive layout and states: adapt. The approved boards use six desktop summary columns and two phone columns; the plan calls for four action-card columns on desktop and two on tablet and phone, with accessible semantics and applicable empty, loading and error states.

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
