# Build Plan: TaskDetail

- Run: run-1
- Output Directory: output/build-plans/TaskDetail/run-1
- Failure Policy: stop

## Sections

### 1. Task navigation and heading

Render Back to Tasks followed by the selected authorized task’s project, title and state. Preserve the HubPersonalBoardView, HubHomeBoard and HubHomeBoardDetail selected task flow inside the Hub shell: mount this page through the existing HubHome entry and route, without creating either. Connect the back action to the existing Tasks flow; if that seam is unavailable, identify it rather than inventing navigation. Check navigation through the real entry. Adapt the heading to the supplied desktop, tablet and phone layouts.

### 2. Task status and current work

Render the task card in reading order: agent and available start time, current work, visible notes, then Open chat. Omit unavailable timestamps and notes. Connect Open chat to the existing agent chat overlay; identify any missing integration seam rather than inventing an action. Do not add a chat composer or form. Verify the action through the real entry and selected task flow. Adapt the card to the supplied desktop, tablet and phone layouts.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| Task navigation and heading — adapt | part | create-new | The approved desktop board uses a drawer close control and the phone board uses a back control, with state, project, time and title in the heading. The new plan calls for Back to Tasks and places available time in the status card. | No match in the indexes; create new. |
| Task status and current work — replace | part | create-new | The approved board centers on a subsession question, response options, subsession list and history. The new plan instead calls for the selected task’s agent, available start time, current work, visible notes and Open chat. | No match in the indexes; create new. |
| CardFrame — new | part | create-new | The plan-shared output specifies a shared frame for the status content; the approved board has separate question and list containers rather than this grouped card. Its desktop crop passed vision checking. | No match in the indexes; create new. |
| Responsive presentation — adapt | part | create-new | The approved board provides desktop and phone layouts; the new plan also calls for tablet adaptation. The supplied heading and status desktop crops passed vision checking. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- Task navigation and heading — adapt: The approved desktop board uses a drawer close control and the phone board uses a back control, with state, project, time and title in the heading. The new plan calls for Back to Tasks and places available time in the status card.
- Task status and current work — replace: The approved board centers on a subsession question, response options, subsession list and history. The new plan instead calls for the selected task’s agent, available start time, current work, visible notes and Open chat.
- CardFrame — new: The plan-shared output specifies a shared frame for the status content; the approved board has separate question and list containers rather than this grouped card. Its desktop crop passed vision checking.
- Responsive presentation — adapt: The approved board provides desktop and phone layouts; the new plan also calls for tablet adaptation. The supplied heading and status desktop crops passed vision checking.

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

- create-new: 4
- reuse-shared-library: 1

Application integration (pending)
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubTaskDetailPage.svelte
Preserve the HubPersonalBoardView, HubHomeBoard and HubHomeBoardDetail selected task flow inside the Hub shell.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Selected authorized task title, project, agent, state, time, current work and visible notes only.
Back to Tasks
Open existing agent chat overlay
Gap — Omit unavailable timestamps and notes. No chat composer or form.
