# Build Plan: Projects

- Run: run-1
- Output Directory: output/build-plans/Projects/run-1
- Failure Policy: stop

## Sections

### 1. Projects overview

Render the Projects heading, visible project count and introductory summary, followed by the project list. Arrange the list in four columns on desktop and two columns on tablet and phone, as shown. Mount this page through the projects page override in HubHome through HubPersonalWorkspace, preserving HubHomeDialogs and HubHomeProjects selection. Identify any missing data or action seams during implementation, and check navigation through the real entry without creating or changing a route.

### 2. Project summaries

Render each visible project as a tile with its supplied display mark, name, current app count, shared status and shared activity, followed by an Open project button. Use a single initial when a display mark is missing. Connect the button to the existing selected-project action; identify any missing action seam and verify it through the real entry. Treat the pictured project names and activity as illustrative and do not fetch extra account data.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| SectionHeading | shared | reuse-shared-library | unspecified | Found in shared library index as SectionHeading; reuse shared library entry. |
| Projects overview — adapt | part | create-new | the approved board has a Projects heading and counts in a dialog; the new desktop crop and section plan place them in a page overview with an introduction. Project summaries — adapt: the board has selectable project rows; the new crop and plan use tiles with supplied marks, app counts, shared status and activity. Grid — new: the planned four-column desktop and two-column tablet and phone layout replaces the board’s list-and-detail arrangement. Open project — keep: the approved board includes this action; connect each tile’s button to the existing selected-project action. CardFrame — adapt: retain the board’s bordered card treatment through the shared frame specified for tiles. SectionHeading — adapt: carry the board’s heading hierarchy into the shared overview heading. Selected-project detail, app lists, page and component inventories, and change history — replace: the board shows these panels, while the supplied page plan calls for summary tiles using only the scoped data. Dialog and phone sheet presentation — replace: the approved board uses a modal and sheet; the planned Projects view is a page override. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- Projects overview — adapt: the approved board has a Projects heading and counts in a dialog; the new desktop crop and section plan place them in a page overview with an introduction. Project summaries — adapt: the board has selectable project rows; the new crop and plan use tiles with supplied marks, app counts, shared status and activity. Grid — new: the planned four-column desktop and two-column tablet and phone layout replaces the board’s list-and-detail arrangement. Open project — keep: the approved board includes this action; connect each tile’s button to the existing selected-project action. CardFrame — adapt: retain the board’s bordered card treatment through the shared frame specified for tiles. SectionHeading — adapt: carry the board’s heading hierarchy into the shared overview heading. Selected-project detail, app lists, page and component inventories, and change history — replace: the board shows these panels, while the supplied page plan calls for summary tiles using only the scoped data. Dialog and phone sheet presentation — replace: the approved board uses a modal and sheet; the planned Projects view is a page override.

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
- reuse-shared-library: 2

Application integration (pending)
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubProjectsPage.svelte
Use the projects page override in HubHome through HubPersonalWorkspace, preserving HubHomeDialogs and HubHomeProjects selection.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Visible project summaries, current app counts, supplied display marks and shared activity only.
Open selected project through existing project action
Gap — Use a single initial for a missing mark. Never fetch extra account data.
