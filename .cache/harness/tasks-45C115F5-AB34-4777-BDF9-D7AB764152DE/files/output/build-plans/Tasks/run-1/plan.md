# Build Plan: Tasks

- Run: run-1
- Output Directory: output/build-plans/Tasks/run-1
- Failure Policy: stop

## Sections

### 1. Tasks heading and scope

At the start of the page, show the Tasks heading, a summary based on the existing tasks in scope, and the Work/Personal scope switch. Preserve HubPersonalBoardView task selection and use the existing scope switch in HubPagesShell. The DOM inventory grounds this order in main.ny > div.ny-wrap > div.ny-head, followed by div.ny-filter. The supplied entry is packages/hub/src/components/projects-sessions/HubHome.svelte; mount the first target through its existing HubPersonalWorkspace tasks-page override as specified by applicationScope.mount. Keep the existing route and entry. Verify navigation through the real entry. Scope-switch behavior belongs to the existing shell and is outside this page plan.

### 2. Task cards

After the heading and scope switch, show the existing in-scope tasks as responsive cards, using each task's project label, title, and actionable status. The DOM inventory grounds this section in ul.ny-grid, li, article.hx-card.ny-tile, its project and title elements, and button.ny-review. Keep example values illustrative; do not add task rows or a new task service. Preserve HubPersonalBoardView task selection and the current detail action that opens the selected task. Verify that opening a task works through the real entry. Any missing seam for rendering existing task data or invoking that detail action must be resolved through the supplied integration context; do not infer a route or access.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| SectionHeading | shared | reuse-shared-library | unspecified | Found in shared library index as SectionHeading; reuse shared library entry. |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| Tasks heading and scope — adapt | part | create-new | the approved board has a Tasks heading and Work/Personal/Both switch; preserve the heading and existing switch while limiting the plan to the supplied Work/Personal scope behavior. The passed crop supports this section. Task cards — adapt: the approved board groups cards by status and shows project, title, and status; retain those cues while rendering only existing tasks in scope and preserving the current selection and detail action. The passed crop supports this section. Shared SectionHeading — keep: it supports the approved board’s Tasks heading, and its crop passed. Shared CardFrame — keep: it supports the approved board’s task cards, and its crop passed. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- Tasks heading and scope — adapt: the approved board has a Tasks heading and Work/Personal/Both switch; preserve the heading and existing switch while limiting the plan to the supplied Work/Personal scope behavior. The passed crop supports this section. Task cards — adapt: the approved board groups cards by status and shows project, title, and status; retain those cues while rendering only existing tasks in scope and preserving the current selection and detail action. The passed crop supports this section. Shared SectionHeading — keep: it supports the approved board’s Tasks heading, and its crop passed. Shared CardFrame — keep: it supports the approved board’s task cards, and its crop passed.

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
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubTasksPage.svelte
Use the tasks page override in HubHome through HubPersonalWorkspace. Preserve HubPersonalBoardView task selection and the scope switch in HubPagesShell.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Only existing tasks visible within scope, project label, task title and actionable status. Sheet examples are illustrative.
Switch scope using the shell
Open the selected task via the current detail action
Gap — No new task service or fabricated rows.
