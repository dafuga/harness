# Build Plan: Settings

- Run: run-1
- Output Directory: output/build-plans/Settings/run-1
- Failure Policy: stop

## Sections

### 1. Settings overview

Render the Settings heading and its summary, followed by exactly four overview cards in the supplied order: Theme, Devices, Projects, and Harness Mac app. Use only the on-device theme, signed-in device count, visible shared project count, and existing Mac app download availability. Theme opens existing Appearance settings; Devices opens existing device management; Projects opens the existing Projects view; Harness opens the existing download only when available. Keep preference changes separate from this overview. The DOM inventory grounds the order in main.ny, div.ny-wrap, div.ny-head, h1#ny-title, p.ny-summary, ul.ny-grid, and its article.hx-card.ny-tile children. Mount this first target through the existing HubPersonalWorkspace in HubHome with the current shell and access checks, as supplied; preserve the entry and existing route. Check navigation through that real entry. Missing destination or download availability seams must remain disabled; do not invent URLs, counts, routes, or actions.

### 2. Settings access cards

Provide the four card actions and supplied access details in Theme, Devices, Projects, Harness order, matching the overview cards. Use existing destinations and the existing Mac app download only when available. Keep unknown destinations or unavailable download actions disabled. The supplied DOM inventory shows the overview grid and article cards, but does not establish these existing navigation or download seams; verify each through the real entry. Reuse this component from HubSettingsPage.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| settings overview — adapt | part | create-new | the approved board has a Settings heading and destinations list, while the vision-checked settings-overview crop passes for the new four-card overview. Settings access cards — adapt: the board includes destination rows, including Projects and Devices, but the new plan reorganizes them into four ordered cards with constrained access details. CardFrame — keep: the approved board uses shared card surfaces, and the vision-checked CardFrame crop passes. Account/profile area — replace: the approved board shows account identity and sign-out, but the supplied scope excludes profile and account access. Vault, inbox, plans, agent settings, and design options — replace: these appear in the approved destination list but are outside the four supplied cards and actions. Sign-out action — replace: present on the approved board but not allowed by the supplied scope. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- settings overview — adapt: the approved board has a Settings heading and destinations list, while the vision-checked settings-overview crop passes for the new four-card overview. Settings access cards — adapt: the board includes destination rows, including Projects and Devices, but the new plan reorganizes them into four ordered cards with constrained access details. CardFrame — keep: the approved board uses shared card surfaces, and the vision-checked CardFrame crop passes. Account/profile area — replace: the approved board shows account identity and sign-out, but the supplied scope excludes profile and account access. Vault, inbox, plans, agent settings, and design options — replace: these appear in the approved destination list but are outside the four supplied cards and actions. Sign-out action — replace: present on the approved board but not allowed by the supplied scope.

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
Use the real settings override through HubPersonalWorkspace in HubHome with the current shell and access checks. Keep preference changes separate from the overview.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Use only the supplied theme on this device, signed-in device count, visible shared project count and availability of the existing Harness Mac app download.
Theme opens existing Appearance settings
Devices opens existing device management
Projects opens existing Projects view
Harness opens the existing Mac app download only when available
Gap — Exactly four cards in order: Theme, Devices, Projects, Harness Mac app. No profile or account access. No inline forms. Disable unknown destinations and do not invent URLs, counts or actions.
