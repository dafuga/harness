# Build Plan: Vault

- Run: run-1
- Output Directory: output/build-plans/Vault/run-1
- Failure Policy: stop

## Sections

### 1. Vault heading and filters

Show the Vault title, phone approval guidance, Back to Home link, and Pending and History switch. Preserve selected state and accessible keyboard operation. Match the desktop, tablet, and phone arrangements.

### 2. Request cards

Show authorized request summaries as a list of four requesting-agent cards in the artboard order, each with its status, request summary, and associated Review action. Use a reusable card with a configurable highlighted treatment that is independent of agent identity. Match the four-column desktop and two-column tablet and phone layouts. Approval remains on the phone; do not introduce account identity, credentials, or new approval behavior. Use an individual representative card crop and distinct tight part crops for visual reference.

### 3. Chief of Staff control

Provide the floating Chief of Staff control, using the compact Chief label on phone and the configured chat action.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| SectionHeading | shared | reuse-shared-library | unspecified | Found in shared library index as SectionHeading; reuse shared library entry. |
| vault-header - VaultHeader | part | create-new | adapt. The approved board has a Requests title, Done and refresh controls; the passed header crop supports a Vault heading, phone-approval guidance, Back to Home, and Pending/History switch. vault-requests - VaultRequests: replace. Replace the approved board’s three pending-request rows with four requesting-agent cards and Review actions, as supported by the passed requests crop. vault-chief - VaultChief: new. The floating Chief of Staff control is absent from the approved board and has a passed crop. CardFrame: new. The approved board has no shared library component; the passed CardFrame crop supports a reusable frame for requesting-agent cards. SectionHeading: new. The approved board has no shared library component; the passed SectionHeading crop supports the Vault title. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- vault-header - VaultHeader: adapt. The approved board has a Requests title, Done and refresh controls; the passed header crop supports a Vault heading, phone-approval guidance, Back to Home, and Pending/History switch. vault-requests - VaultRequests: replace. Replace the approved board’s three pending-request rows with four requesting-agent cards and Review actions, as supported by the passed requests crop. vault-chief - VaultChief: new. The floating Chief of Staff control is absent from the approved board and has a passed crop. CardFrame: new. The approved board has no shared library component; the passed CardFrame crop supports a reusable frame for requesting-agent cards. SectionHeading: new. The approved board has no shared library component; the passed SectionHeading crop supports the Vault title.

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
