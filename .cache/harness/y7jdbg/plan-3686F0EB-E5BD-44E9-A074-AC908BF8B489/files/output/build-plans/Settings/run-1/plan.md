# Build Plan: Settings

- Run: run-1
- Output Directory: output/build-plans/Settings/run-1
- Failure Policy: stop

## Sections

### 1. Settings overview

Render the Settings heading and preference summary, followed by the responsive cards in artboard order: Theme, Devices, Projects, and Harness. Use only supplied appearance, linked device count, profile, and account-access state; treat example values as illustrative. The DOM inventory grounds this section in main.ny, h1#ny-title, p.ny-summary, ul.ny-grid, and its article.hx-card.ny-tile children. Reuse the verified settings page component and mount it through HubPersonalWorkspace in HubHome as specified; preserve the existing entry and route. Retain AccountMenu destinations and existing access checks. Keep unknown destinations disabled, add no inline settings forms, and check navigation through the real entry.

### 2. Settings access cards

Provide the settings card content and actions for appearance, linked devices, shared projects, and Harness account access, matching the supplied desktop, tablet, and phone artboards. Display only the supplied state and open existing destinations subject to current access checks. Preserve disabled behavior for unknown destinations and do not add inline forms. Check that card actions navigate through the real entry and existing route.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| Settings overview — adapt | part | create-new | the approved board has a Settings heading, account summary, and destination list; the new plan reorganizes this into a preference summary and responsive Theme, Devices, Projects, and Harness cards, as shown by the vision-checked settings-overview crop. Settings access cards — adapt: the board uses destination rows for Devices and Projects, while the plan uses access cards for appearance, linked devices, shared projects, and Harness access; the settings-access crop passed. CardFrame — keep: the shared framing supports both planned sections and its crop passed. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- Settings overview — adapt: the approved board has a Settings heading, account summary, and destination list; the new plan reorganizes this into a preference summary and responsive Theme, Devices, Projects, and Harness cards, as shown by the vision-checked settings-overview crop. Settings access cards — adapt: the board uses destination rows for Devices and Projects, while the plan uses access cards for appearance, linked devices, shared projects, and Harness access; the settings-access crop passed. CardFrame — keep: the shared framing supports both planned sections and its crop passed.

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
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubSettingsPage.svelte
Use the settings page override through HubPersonalWorkspace in HubHome. Retain the AccountMenu destinations and existing access checks.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Only display state already supplied for profile, appearance, linked device count and account access. No secrets.
Open existing profile, appearance, devices and account access destinations
Gap — No inline settings forms. Disable unknown destinations.
