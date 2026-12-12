# Build Plan: Vault

- Run: run-1
- Output Directory: output/build-plans/Vault/run-1
- Failure Policy: stop

## Sections

### 1. Vault heading and navigation

Render the Vault heading, phone approval guidance, Back to Home, and Pending/History selection in the order shown. Mount VaultView through the existing +page.svelte and HubHome entry, wiring HubHome through the HubPersonalWorkspace / HubPagesShell onOpenVault slot while preserving shared caller APIs. Verify navigation to Vault through the real entry, including sidebar, rail, and More. Do not generate or replace the entry or route.

### 2. Request cards

Show only explicitly authorized pending-request summaries containing the requesting agent, task, and status; show an empty or unavailable state when summaries are missing. Render a shared representative card in a responsive grid of four, two, and two columns for desktop, tablet, and phone. Sheet values are illustrative only. Review opens the existing native Vault handoff when available; approval remains on the phone. The web has no authorized summary source or request details, and History has no supplied data source.

### 3. Floating Chief

Place the existing floating Chief control after the request grid, matching its position and compact phone presentation in the artboards. Use the existing Chief interaction.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| Vault heading and navigation — VaultView | part | create-new | adapt. The approved Requests board has a Done control and Requests heading; the checked Vault crop and plan call for a Vault heading, phone guidance, Back to Home, and Pending/History selection. Request cards — VaultRequests: adapt. The approved board uses a pending-request list; the checked crop and plan use a responsive card grid limited to authorized agent, task, and status summaries. CardFrame: new. The checked crop and shared plan specify a shared request-card frame absent from the approved board. Floating Chief — VaultChief: new. The checked crop and plan add the existing floating Chief interaction, which is absent from the approved board. Brokers and latest login: replace. Those approved-board sections have no authorized data in the supplied Vault plan and give way to the request-focused layout. Refresh and request-detail actions: replace. The approved board depicts refresh and clickable request rows; the supplied actions allow Review only through the existing native handoff when available. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- Vault heading and navigation — VaultView: adapt. The approved Requests board has a Done control and Requests heading; the checked Vault crop and plan call for a Vault heading, phone guidance, Back to Home, and Pending/History selection. Request cards — VaultRequests: adapt. The approved board uses a pending-request list; the checked crop and plan use a responsive card grid limited to authorized agent, task, and status summaries. CardFrame: new. The checked crop and shared plan specify a shared request-card frame absent from the approved board. Floating Chief — VaultChief: new. The checked crop and plan add the existing floating Chief interaction, which is absent from the approved board. Brokers and latest login: replace. Those approved-board sections have no authorized data in the supplied Vault plan and give way to the request-focused layout. Refresh and request-detail actions: replace. The approved board depicts refresh and clickable request rows; the supplied actions allow Review only through the existing native handoff when available.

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
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/components/projects-sessions/VaultView.svelte
Use HubHome through HubPersonalWorkspace / HubPagesShell onOpenVault for sidebar, rail and More. Preserve shared caller APIs.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Only explicitly authorized pending-request summaries with requesting agent, task and status. Missing summaries mean unavailable or empty. Sheet values are examples only.
Back to Home
Pending/History selection
Review opens existing native Vault handoff only when available. Approval stays on the phone.
Use existing floating Chief
Gap — Web has no authorized summary source or request details. Native launcher and badge count only.
