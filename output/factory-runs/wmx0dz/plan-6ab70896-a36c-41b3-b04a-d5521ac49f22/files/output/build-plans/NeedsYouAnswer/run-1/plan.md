# Build Plan: NeedsYouAnswer

- Run: run-1
- Output Directory: output/build-plans/NeedsYouAnswer/run-1
- Failure Policy: stop

## Sections

### 1. Needs you answer page

Compose the main answer view in reading order, with back navigation, question context and supplied choices. Mount it through the existing HubHomeCards, HubHomeNeedsYou and HubHomeAsk flow in HubHome; preserve the existing route, response handlers, focus and back navigation. Verify navigation through that real entry. If the question is unavailable, show its unavailable state without inventing content or submitting.

### 2. Question context

Show the existing back action followed by the authorized project display name, question and summary, matching the identity, heading and summary order in the artboard. Preserve the existing back and focus behavior; identify any missing data or navigation seam rather than inventing one.

### 3. Answer choices

Render only supplied choices and their recommendation and response state as selectable cards after the question. Use the existing response handler; Other opens the existing separate answer modal. Keep forms out of cards and show an unavailable state when an action is unavailable. Arrange choices in a row on larger screens and stack them on phones. Identify any missing handler or modal seam without inventing behavior.

## Shared Settlement

| Shared item | Kind | Decision | Change-fit | Reason |
| --- | --- | --- | --- | --- |
| CardFrame | shared | reuse-shared-library | unspecified | Found in shared library index as CardFrame; reuse shared library entry. |
| answer-page - HubNeedsYouAnswerPage | part | create-new | new. The approved board shows a list of questions; the checked answer-page crop covers a selected-question view. question-context - NeedsYouPrompt: adapt. The approved board presents project identity and question headings on list cards; the checked crop adds the selected question's back action and summary. answer-choices - NeedsYouChoice: adapt. The approved board presents choices and recommendations within list cards; the checked crop presents supplied choices as cards in the answer view. CardFrame: new. The checked crop and shared plan specify a shared frame for answer cards; the approved board has no listed shared library component. | No match in the indexes; create new. |

## Change-Fit Classification Per Part

- answer-page - HubNeedsYouAnswerPage: new. The approved board shows a list of questions; the checked answer-page crop covers a selected-question view. question-context - NeedsYouPrompt: adapt. The approved board presents project identity and question headings on list cards; the checked crop adds the selected question's back action and summary. answer-choices - NeedsYouChoice: adapt. The approved board presents choices and recommendations within list cards; the checked crop presents supplied choices as cards in the answer view. CardFrame: new. The checked crop and shared plan specify a shared frame for answer cards; the approved board has no listed shared library component.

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
packages/hub/src/components/projects-sessions/HubHome.svelte → packages/hub/src/built/pages/HubNeedsYouAnswerPage.svelte
Open the selected question via the HubHomeCards, HubHomeNeedsYou and HubHomeAsk flow. Preserve the existing response handlers, shared shell, focus and back navigation.
Verify navigation through the existing entry opens this view before accepting the build. A standalone render is insufficient.
Only the current authorized question, project display name, summary and supplied choices, recommendation and response state. Do not copy sheet examples into production.
Back to Needs you
Choose an offered answer using the existing handler
Other opens the existing separate answer modal. No forms inside list cards.
Gap — When the question or an action is unavailable, show its unavailable state without inventing options or submitting.
