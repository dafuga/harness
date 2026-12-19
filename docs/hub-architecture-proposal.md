# Hub architecture proposal

[One-page summary](hub-architecture-summary.md) · Source snapshot `21d3ef0d3db` · Proposal only · Pair with the reviewed designs from pv96qa.

**Keep one composition per page.** A route passes identity, selection and platform capabilities. A page composes components. Components own focus, layout and local input, then emit intents. Factories own data access, permission checks, transformations, writes and receipts. Keep transports, helpers and stores private to their owner. Keep SvelteKit, native bridges and Swift security boundaries intact.

## What actually connects

- [Explore](../packages/hub/src/lib/explorer/readLiveProjectParts.ts) reads [34 designs](../designs/factories), not a package-level factories directory. It marks every built UI file Live and counts nonempty step directories **or** [listed bindings](../packages/hub/src/lib/explorer/readFactoryMetadata.ts) as Complete. Its UI scan omits native and Reports consumers. The same basename can mean two files.
- [Built steps](../output/built-factories) exist for 22 designs. The [API manifest](../packages/hub/src/lib/factories/hubApiFactoryDispatch.ts) names 14, four overlapping. Two more have CLI wiring recorded. That accounts for all 34. No direct built-step imports surfaced in the three app source trees. A handler can implement a contract independently. Verify the invoked operation before claiming parity.
- Of 12 [built pages](../packages/hub/src/built/pages), route imports reach Tasks on both bundles and Explore, ProjectFactories and Reminders on web. The other eight have examples or defaults but no route path found below. Examples alone do not establish a production fallback. Metadata names HubExplorePage, HubProjectsPage and HubProjectDetailPage even though those exact built pages are absent.
- [Web Home](../packages/hub/src/components/projects-sessions/HubHome.svelte) and [DesktopHome](../packages/desktop/src/components/projects-sessions/DesktopHome.svelte) both assemble cards, dialogs and [workspace](../packages/reports/src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte). Web overrides Tasks and Reminders, native only Tasks. [Native layout](../packages/desktop/src/routes/+layout.svelte) polls sign-in. HubProjectsRouteView loads projects and refreshes sessions. [API handlers](../packages/hub/src/lib/factories/hubApiFactoryHandlers.ts) still import policies and stores under routes. Move these responsibilities behind the corresponding contracts.

## Target map and factory inventory

Names below omit the Factory suffix except literal `UiDesign`. **B** means steps present, **A** API binding, **C** CLI wiring in Explore. These are source observations. The final column proposes ownership across web, Mac and iPhone.

| Surface | Factory | Current path → target components and behavior |
|---|---|---|
| Home | Home BA | HubRootPage / DesktopRootRouteView → shared HubHomePage with HubHomeHeader, HubHomeCards and HubHomeDialogs. Keep platform account and project actions as slots. |
| Tasks board | Tasks B | HubTasksRouteView and DesktopTasksRouteView → HubTasksDuetPage, TaskScopeBar, TaskListSection and TaskRow. Replace parallel HubPersonalBoardView after matching work/personal filters. |
| Task detail | TaskDetail B | HubBuiltTasksDuet currently maps replies, hides done IDs and posts chat. Keep TaskDetailPane, TaskStepsCard, TaskOptionList, TaskBottomInput and TaskUndoToast. Reconcile by receipt and restore rejected changes. |
| Reminders | Reminders B | Web HubBuiltReminders polls receipts. Direct /reminders imports Reports HubRemindersPage. Native uses HubCalendarPage. Use one built HubRemindersPage with ReminderGroupCard, ReminderRow and calendar mode. |
| Agents | Agents BA | HubPersonalAgentsView → HubAgentsPage using HubAgentCard, HubAgentDetailPage and HubDockChat. Preserve scope and selection. |
| Projects | Projects B, ProjectDetail B | ProjectList / native ProjectOverview → shared list with ProjectCreate and HubProjectOverviewPage for selection. Keep HostedWorkspace and WorkspaceShell for tools. |
| Plans and schedule | Plans B, Scheduled B | Workspace opens dialogs. Reuse HubHomePlanDetail inside HubPlansPage and schedule rows inside HubScheduledPage. Keep plan steps separate from recurring runs. |
| Explore | Explorer BA | [Web loader](../packages/hub/src/routes/explore/+page.server.ts) reads disk. Share HubExplorePartsPage and ExplorePartDetail via a revision-bound snapshot on native. Keep CatalogView for entity inspection. |
| Queued work | TrackerOverview A, Tasks B | No queue panel in HubExplorePartsPage. Add QueuedWorkPanel for project-scoped waiting tasks, reason, freshness and link to detail. Confirm queue meaning with pv96qa before binding. Missing data must say unavailable. |
| Factories | Explorer BA, ProjectDetail B | Keep HubProjectFactoriesPage as the Explore tab. Show separate design, steps, binding, consumer and last verified revision fields. |
| Settings and sign-in | Settings B, AuthDevices B, PushNotifications A | Consolidate HubFrame and native settings content into HubSettingsPage with AppearanceSettings, LinkedComputers and platform slots for AgentSettings and push. HubSignInGatePage hosts LoginPanel or AccountSignIn. |
| Vault | VaultRequests B, CloudGrants A, ProtectedBrowser A | HubVaultPage gets redacted summaries only. Keep Mac VaultSetup and phone VaultRootView, RequestsView and RequestReviewView for protected operations. |
| Shared services | HubApiGateway A, AccountSync A, PersonalApi A, OutgoingDrafts A, SpeechTranscription A, Feedback BA, Downloads A | Keep gateway and sync behind sessions, personal data behind workspace, explicit send approval in HubHomeOutgoingDraftEditor, dictation in SpeechMicButton, FeedbackWidget and HomeDownload. |

**Tooling (10).** DesignFactory B, FactoryPlanFactory C and FactoryBuildFactory C own factory creation. UIDesignFactory B, UIPlanFactory B and UIBuildFactory B drive [UI commands](../src/commands/development-tooling/factory-command/uiCommandFactory.ts). Compare UiDesign B, PlanFactory B and BuildFactory B with those commands before retiring overlapping entry points. Keep TestFactory B for verification. No page should depend on the build pipeline.

## Ordered sessions

Each target below is one session. Run `harness design <kind> <name>`, then `harness plan <kind> <name>`, then `harness build <kind> <name>` at their respective approval gates. Pin `--model muse-ember-1.1:max` first on each command. Use `--no-publish` on UI commands. Reuse approved inputs when current. Start with offline fixtures, then prove the actual caller. No implementation or publication is authorized here.

| Order | Kind and name | Bound change and exit check |
|---|---|---|
| 1 | component DesktopTasksRouteView | Remove [implicit demo fallback](../packages/desktop/src/components/projects-sessions/DesktopTasksRouteView.svelte). Only explicit demo may show examples. Test missing source, empty and connected. |
| 2 | factory TasksFactory | Replace native board derivation with one projection. Compare IDs and order for stale, mixed and filtered inputs. |
| 3 | factory TaskDetailFactory | Move done, undo and reply reconciliation out of HubBuiltTasksDuet. Test duplicate, delayed and rejected receipts. |
| 4 | page HubTasksDuetPage | Bind both routes and workspace to the same projection. Prove selection, reply and undo after reload at narrow and wide widths. |
| 5 | factory ExplorerFactory | Replace guessed consumers with path and revision evidence. Test duplicate names and an unmounted page. |
| 6 | page HubExplorePartsPage | Read the same snapshot on native and web. Verify tab links, missing snapshot and factory detail. |
| 7 | component QueuedWorkPanel | Bind authorized queue rows. Test cross-project isolation, empty, stale and drill-through. |
| 8 | factory HomeFactory | Extract shared snapshot composition. Compare disconnected and stale account results. |
| 9 | page HubHomePage | Replace duplicated shell composition. Verify native actions and browser deep links. |
| 10 | factory RemindersFactory | Centralize receipt polling. Verify one create across reconnect and timeout. |
| 11 | page HubRemindersPage | Route both web entries and native workspace through one list/calendar model. Compare dates and scopes. |
| 12 | page HubAgentsPage | Bind agent selection and chat. Verify offline and active runs. |
| 13 | factory ProjectsFactory | Move list loading out of HubProjectsRouteView. Reject stale actor responses. |
| 14 | page HubProjectOverviewPage | Bind selected project and tools. Test revoked access and back navigation. |
| 15 | page HubPlansPage | Replace the opener with list and selected plan. Verify step order. |
| 16 | page HubScheduledPage | Bind recurring jobs. Verify next run across time zones. |
| 17 | factory AuthDevicesFactory | Move native polling behind the bridge. Test cancellation and late sign-in. |
| 18 | page HubSettingsPage | Compose shared sections. Verify unsupported controls stay hidden. |
| 19 | page HubVaultPage | Bind redacted requests. Verify denial, expired requests and phone-only approval. |

Before switching each entry, compare loading, empty, populated, denied and failed states on web, Mac and iPhone. Roll back by restoring the previous entry binding. Retire duplicates only after interaction and persistence parity. Keep unrelated game, development and reporting tools outside this migration.

<details>
<summary>Component inventory by import path and platform</summary>

Static traversal from both apps’ SvelteKit pages and layouts through literal relative and workspace alias imports in Svelte, TS and JS. Paths start at packages/&lt;workspace&gt;/src and group nested folders. Web reaches 255 files, native 244, with 197 shared. Native means the desktop bundle also packaged by [Capacitor](../packages/desktop/capacitor.config.ts). Reachability includes conditional branches and forwarding files. It cannot prove rendering, dynamic resolution or device behavior. Unreached covers local Hub and desktop files. Framework route files and compiler-injected elements are excluded.

| Entry | Workspace / folder | Svelte names |
|---|---|---|
| Both | desktop/components/agents-providers | AgentControls, AgentEffortPicker, AgentModelPicker, ChatAgents, ProjectAgent |
| Both | desktop/components/development-tooling | DeploymentActivity, DeploymentDetails, DeploymentDialog, DeploymentProgress, DeploymentRoute, EnvironmentPicker |
| Both | desktop/components/execution-runtimes | RuntimeArtifact, RuntimeBehavior, RuntimePane, RuntimeRun, RuntimeScreens |
| Both | desktop/components/explorer-ui | CatalogView, EntityCard, EntitySectionTabs, EntityView, ReferenceText, ThreadLinks, ThreadPanel |
| Both | desktop/components/git-source-history | ThreadHistory, HistoryPanel |
| Both | desktop/components/networking-security | HostedConnection, RemoteConnection, RemoteDevices, RemoteHostPanel, RemotePhonePanel |
| Both | desktop/components/planning-collaboration | PlanBadge, DesignPanel |
| Both | desktop/components/projects-sessions | WorkspaceLink, WorkspaceShell, NavBar, ProjectSwitcher |
| Both | desktop/components/reports-media | RuntimeAudio |
| Both | desktop/components/shared-primitives | AnnotatedImage, ApprovalButton, ChoiceDialog, ChoiceRow, ChoiceRows, Composer, ContractPanel, CoveragePanel, DetailsPanel, Icon, ImageThumbnail, MeasuresPanel, MessageList, PriorImage, RelationshipsPanel, RevisionPicker, SegmentedChoice, StatusBar, RecordedPreview |
| Both | desktop/components/verification-evidence | RuntimeEvidence |
| Both | hub/built/components | TaskBottomInput, TaskDetailHeader, TaskDetailPane, TaskListSection, TaskMessageBubble, TaskOptionList, TaskRow, TaskScopeBar, TaskStatusIcon, TaskStepsCard, TaskUndoToast |
| Both | hub/built/pages | HubTasksDuetPage |
| Both | hub/components/projects-sessions | HubBuiltTasksDuet |
| Both | reports/components/- | BrandMark, FilterDialog, Modal, Select |
| Both | reports/components/accounts-access | DeviceListRow |
| Both | reports/components/explorer-ui | EntityExamples, EntitySearchResults, EntityStates, HarnessIcon, EntityCases, EntitySearch, Card, EmptyState, Notice, OtherAnswerModal, Pill, SpecDocumentView, ViewSpecButtons, ViewSpecModal |
| Both | reports/components/planning-collaboration | AskDesignViewer, DesignsHeader, FloatingChat, ArtboardFrame, ArtboardFull, CanvasToolbar, DesignCanvas, SandboxedArtboard |
| Both | reports/components/projects-sessions | ActivityList, DeliveryReviewActions, TrackerPlanningDetails, HubAddChannelDialog, HubAddToolDialog, HubAgentCard, HubAgentDetailPage, HubCalendarItemRow, HubCalendarPage, HubCalendarPhone, HubChessBoard, HubDock, HubDockChat, HubDockList, HubDockPick, HubHomeAddSession, HubHomeAgents, HubHomeAgentsSection, HubHomeAsk, HubHomeBoard, HubHomeBoardCard, HubHomeBoardCards, HubHomeBoardDetail, HubHomeBoardNav, HubHomeBoardStrip, HubHomeCard, HubHomeCards, HubHomeChoices, HubHomeComposer, HubHomeComputerDetail, HubHomeCosChat, HubHomeDashboard, HubHomeDialogs, HubHomeDirectory, HubHomeHeader, HubHomeNeedsYou, HubHomeNotStarted, HubHomeOutgoingDraftCard, HubHomeOutgoingDraftEditor, HubHomePlanDetail, HubHomePlannable, HubHomePlans, HubHomePreference, HubHomeProjectCard, HubHomeProjects, HubHomeQuota, HubHomeQuotaPills, HubHomeReminder, HubHomeReminderDetail, HubHomeReminderGroup, HubHomeReminders, HubHomeRow, HubHomeSchedule, HubHomeSkeleton, HubHomeUsage, HubHomeUsageList, HubHomeWork, HubHomeWorkCards, HubNewAgentDialog, HubNewReminderDialog, HubPagesShell, HubPersonalAgentsView, HubPersonalBoardView, HubPersonalChatOverlay, HubPersonalWorkspace, HubQuotaSubscription, HubReplyDetail, HubReplyListCard, HubScopeSwitch, HubSendCard, ProjectOverview, ProjectOverviewCard, ProjectOverviewItem, ProjectOverviewState |
| Both | reports/components/reports-media | AudioComparison |
| Both | reports/components/shared-primitives | AppearanceSettings, BrandMark, CodeLine, ComparePanes, DataTable, DetailList, FilterDialog, LinkifiedText, LoadingState, Modal, Select, SpeechMicButton, BrowserErrors, ImageZoom, RecordedValue, Status, UsageExamples |
| Both | reports/components/verification-evidence | AudioEvidence, AudioIcon, EvidenceCard, EvidenceProvenance, EvidenceViewer, RegressionProof, VideoEvidence, VideoGraphNavigation |
| Native | desktop/components/accounts-access | AccountSignIn, VaultSetup |
| Native | desktop/components/agents-providers | AgentSettings |
| Native | desktop/components/development-tooling | TrackerWork, TrackerInbox, TrackerInboxAsk, TrackerInboxChoices, TrackerInboxDetail, TrackerInboxRecord, TrackerInboxReminder, TrackerInboxReminders, TrackerInboxRows, TrackerInboxWrites |
| Native | desktop/components/game-authoring | GameCheckpointEditor, GameCheckpointImage, GameCheckpointPane, GameControls, GameCreate, GameGraph, GameGraphFit, GameLevelBrief, GameLevelPlan, GameLevelPreview, GameLevelReview, GameLiveAi, GameLiveVideo, GameMechanics, GameNavigationGuard, GameTextField, GameTrace, GameViewFields, GameWorkspace, GameWorkspaceChips, GamePreview |
| Native | desktop/components/projects-sessions | DesktopDesignsRouteView, DesktopGameRouteView, DesktopHome, DesktopProjectsRouteView, DesktopRootRouteView, DesktopSettingsRouteView, DesktopTasksRouteView, DesktopTrackerRouteView, NativeAccountMenu, NativeHomeShell, ProjectGate |
| Native | reports/components/projects-sessions | HubHomeLive, HubHomeLiveProject |
| Unreached | desktop/components/networking-security | RemoteApproval |
| Unreached | hub/built/pages | HubAgentsPage, HubHomePage, HubPlansPage, HubProjectOverviewPage, HubScheduledPage, HubSettingsPage, HubSignInGatePage, HubVaultPage |
| Web | hub/built/components | ExplorePartDetail, FeedbackDialog, FeedbackWidget, HubRemindersAttentionChips, HubRemindersHelperText, HubRemindersPageTitle, HubRemindersPersonalReminders, HubRemindersSummaryAndNewReminderAction, HubRemindersWorkReminders, AttentionChip, CardFrame, IconAction, NewReminderButton, ReminderGroupCard, ReminderList, ReminderMetaTag, ReminderRow, SectionHeading, HubAppShell |
| Web | hub/built/pages | HubExplorePartsPage, HubProjectFactoriesPage, HubRemindersPage |
| Web | hub/components/accounts-access | AccountMenu, HubDevicesRouteView, HubNativeHandoffRouteView, LinkedComputers, LoginPanel |
| Web | hub/components/agents-providers | XfeedPanel |
| Web | hub/components/planning-collaboration | HostedDesigns |
| Web | hub/components/projects-sessions | DeliveredFeatures, HostedWorkspace, HubAgentDock, HubBuiltReminders, HubFeedbackOverlay, HubHome, HubHomeNotificationSettings, HubHomeNotifications, HubInviteRouteView, HubProjectsRouteView, HubRemindersRouteView, HubRootPage, HubSettingsRouteView, HubTasksRouteView, HubTrackerOverviewRouteView, ProjectCreate, ProjectList, InvitationForm |
| Web | hub/components/public-site | HomeDownload, HomeFeatures, HomeHero, HomePage, HomeSteps |
| Web | hub/components/shared-primitives | HubFrame, InviteAccept, MembersPanel, NativeApproval |
| Web | hub/components/verification-evidence | EmailProofPanel |
| Web | reports/components/projects-sessions | HubRemindersPage |

**iPhone native UI** under [App](../packages/desktop/ios/App/App) includes HarnessViewController and these Swift views and bridges, inventoried by declaration.

- Entry and pairing — VaultSceneHost, VaultRootView, VaultInviteView, EnrollmentView, PairingView, PairingQRScanner, LivePairingScanner, PublicCode, PeerFields, VaultAccountPickerSection.
- Requests and entries — RequestsView, RequestReviewView, PrivateBrowserReviewView, VaultAddReviewView, EntriesView, EntryEditor, CardEditor, ProtectedField, ImportReviewView, CredentialVaultMoveView, CredentialVaultMoveRow.
- Connections — BrokerSettingsView, BrokerConnectionView, BrowserViewerPairingView, CloudGrantSection, ProtectedBrowserSection, ProfileLogin, ProfileControls.
- Recovery — BackupBrokerSelection, ExportBackupView, RestoreBackupView, BackupTextField, RecoveryKeySetupView, UpdateRecoveryBackupView, RestoreWithRecoveryKeyView.

</details>
