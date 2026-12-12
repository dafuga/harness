# Build Plan: Reminders

- Run: run-1
- Output Directory: output/build-plans/Reminders/run-1
- Failure Policy: stop

## Sections

### 1. Reminders heading and day summary

Render the Reminders heading and the supplied “Fri 11 Dec · Lisbon · Today” summary together as the page heading, matching their order and legibility across the approved desktop, tablet, and phone artboards. This component is the first target, ReminderAgendaTile, mounted through the existing HubHome builtReminders override via HubBuiltReminders and HubRemindersPage; preserve the typed caller contracts, date, scope, and existing New reminder action. Keep this heading separate from the agenda. Check navigation through the real entry; a standalone view does not prove navigation.

### 2. Today reminder agenda

Render the four supplied reminder summaries in due-time order, each with its due time, project name, reminder title, and Open action: 09:00 Harness — Review release notes; 11:30 Nudge — Set focus block; 14:00 Harbor — Check sync status; 16:30 Fluora — Share palette draft. Preserve the Work/Personal scope controls and existing New reminder action shown with the agenda, using the existing shell scope switch and action. Match the responsive card arrangement and readable content in all three approved artboards. Compare each actual crop to the board and reject missing, clipped, or incorrect content. The supplied DOM inventory places the heading and actions before the agenda list. Keep data within the authorized agenda summaries, due times, day, and scope; no inline creation or extra data access. Check navigation through the real entry.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| NewReminderButton | shared | reuse-shared-library | unspecified | Found in shared library index as NewReminderButton; reuse shared library entry. |
| Reminders heading and day summary — adapt | part | create-new | the approved board has a Reminders heading and a separate count summary; the plan changes the summary to “Fri 11 Dec · Lisbon · Today.” The tablet crop passed. | No match in the indexes; create new. |
| Today reminder agenda — replace | part | create-new | the approved board shows Work and Personal groups with sample reminders and Done/Snooze controls; the plan replaces these with four supplied, due-time-ordered summaries and Open actions. Preserve scope controls and the authorized agenda data limits. The tablet crop passed. | No match in the indexes; create new. |
| NewReminderButton — keep | part | create-new | the approved board places New reminder outside the list, and the shared-component plan preserves that placement and existing action. The tablet crop passed. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- Reminders heading and day summary — adapt: the approved board has a Reminders heading and a separate count summary; the plan changes the summary to “Fri 11 Dec · Lisbon · Today.” The tablet crop passed.
- Today reminder agenda — replace: the approved board shows Work and Personal groups with sample reminders and Done/Snooze controls; the plan replaces these with four supplied, due-time-ordered summaries and Open actions. Preserve scope controls and the authorized agenda data limits. The tablet crop passed.
- NewReminderButton — keep: the approved board places New reminder outside the list, and the shared-component plan preserves that placement and existing action. The tablet crop passed.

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

- create-new: 3
- reuse-shared-library: 1

Application integration (pending)
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubRemindersPage.svelte
Use existing HubHome builtReminders override via HubBuiltReminders and HubRemindersPage. Preserve typed caller contracts, date, scope and New reminder action.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Only authorized reminder summaries, due times, day and scope in the existing agenda.
Today
Switch scope using the shell
Open existing New reminder action outside the list
Gap — No inline creation or extra data access.
