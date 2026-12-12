# Build Plan: Agents

- Run: run-1
- Output Directory: output/build-plans/Agents/run-1
- Failure Policy: stop

## Sections

### 1. Agents heading and scope selector

Render the Agents heading, the supplied summary, and Work and Personal scope controls. Match the desktop, tablet, and phone artboards; the DOM inventory shows the heading, summary, and filter buttons before the agent grid. Use the existing Agents page override in HubHome through HubPersonalWorkspace to mount the first target. Preserve HubPersonalAgentsView and the single chat overlay. The scope-switching seam is the shell action; do not add global shell behavior to this page section. Verify navigation through the real existing entry and route.

### 2. Agent status tiles

Render the responsive agent card grid in the supplied order. Each tile uses only a current scoped agent summary, role or task, and availability state; the sample names, statuses, and tasks in the artboards are illustrative. The first tile may receive the visual emphasis shown. Use the existing chat action to open the selected agent in the preserved single chat overlay. The supplied inventory grounds this section in the ny-grid list, ny-tile articles, metadata, task heading, and ny-chat button. No data seam is supplied for identity lookup or synthetic rows; preserve those gaps. Verify the grid and chat action through navigation from the real entry.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| SectionHeading | shared | reuse-shared-library | unspecified | Found in shared library index as SectionHeading; reuse shared library entry. |
| agents-heading-and-scope | part | create-new | adapt — the approved desktop and phone boards show the Agents heading and summary, while the new plan adds Work/Personal scope controls to support the specified shell scope switch. Agent-status tiles: adapt — both approved boards show ordered agent cards with summary metadata and Open chat; the plan correctly limits content to current scoped summaries and preserves the existing chat overlay. SectionHeading: keep — the shared heading and summary match the approved boards’ heading and summary, and the phone crop passed vision review. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- agents-heading-and-scope: adapt — the approved desktop and phone boards show the Agents heading and summary, while the new plan adds Work/Personal scope controls to support the specified shell scope switch. Agent-status tiles: adapt — both approved boards show ordered agent cards with summary metadata and Open chat; the plan correctly limits content to current scoped summaries and preserves the existing chat overlay. SectionHeading: keep — the shared heading and summary match the approved boards’ heading and summary, and the phone crop passed vision review.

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
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubAgentsPage.svelte
Use the agents page override in HubHome through HubPersonalWorkspace. Preserve HubPersonalAgentsView and the single chat overlay.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Only current scoped agent summaries, role or task and availability state.
Switch scope using the shell
Open chat with selected agent through existing action
Gap — No new composer, identity lookup or synthetic production rows.
