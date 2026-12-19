import type { HubFactorySide, HubPartAliasEntry, HubPartKind } from './hubPartAliases.types';

function parseRows(
	raw: string,
	kind: HubPartKind,
	side?: HubFactorySide
): readonly HubPartAliasEntry[] {
	return raw
		.trim()
		.split('\n')
		.map((line) => {
			const [canonical, plainName, was = ''] = line.split(';');
			return {
				canonical,
				kind,
				plainName,
				was: was ? was.split('|') : [],
				...(side ? { side } : {})
			};
		});
}

const PAGES = parseRows(
	`HomePage;Home;HubHomePage|HubHome|DesktopHome
TasksPage;Tasks;HubTasksDuetPage
SchedulesPage;Schedules;HubRemindersPage|HubScheduledPage
AgentsPage;Agents;HubAgentsPage
ProjectsPage;Projects;HubExplorePartsPage|HubProjectOverviewPage|HubProjectFactoriesPage
PlansPage;Plans;HubPlansPage
PrototypePage;Prototype
VaultPage;Vault;HubVaultPage
SettingsPage;Settings;HubSettingsPage
SignInPage;Sign-in;HubSignInGatePage`,
	'page'
);

const COMPONENTS = parseRows(
	`AppShell;Menu and page frame;HubAppShell|HubFrame|HubPagesShell|NativeHomeShell
PageHeader;Page title and search;HubHomeHeader|HubRemindersPageTitle|HubHomeBoardNav
ScopeSwitch;Work, Personal, All;TaskScopeBar|HubScopeSwitch
DetailPanel;Side panel;TaskDetailPane|TaskDetailHeader|HubHomeBoardDetail|HubHomeReminderDetail|HubHomeComputerDetail|HubReplyDetail
ListRow;List row;ReminderRow|HubHomeRow|HubHomeReminder|HubCalendarItemRow|DeviceListRow|HubReplyListCard
ListGroup;Group of rows;ReminderGroupCard|ReminderList|CardFrame|SectionHeading|HubHomeReminderGroup|HubHomeNeedsYou
NumberTile;Number tile;HubHomeCards|HubHomeCard
StatusLabel;Status label;Pill|TaskStatusIcon|AttentionChip|ReminderMetaTag|PlanBadge
UndoMessage;Undo message;TaskUndoToast
EmptyMessage;Empty or failed message;EmptyState|LoadingState|HubHomeSkeleton|ProjectOverviewState
TaskCard;Task card;TaskRow|HubHomeBoardCard|HubHomeWorkCards|HubHomeWork|ProjectOverviewItem
TaskBoard;Task board;TaskListSection|HubHomeBoard|HubHomeBoardCards|HubHomeBoardStrip|HubPersonalBoardView
StepList;Steps;TaskStepsCard
ChoiceList;Choices for you;TaskOptionList|HubHomeChoices|ChoiceRows|ChoiceDialog|OtherAnswerModal
DraftCard;Message to send;HubHomeOutgoingDraftCard|HubHomeOutgoingDraftEditor|HubSendCard
ChessBoard;Chess board;HubChessBoard
WayfinderMap;Wayfinder map
TimelineCard;Timeline
TimelinePlayer;Timeline player
ScreenGallery;Screenshots;ImageZoom|AskDesignViewer
ChatWindow;Chat window;HubDockChat|HubDock|HubDockList|HubDockPick|HubPersonalChatOverlay|HubHomeCosChat|FloatingChat
MessageBubble;Message;TaskMessageBubble|MessageList
MessageBox;Message box;TaskBottomInput|HubHomeComposer|Composer|HubHomeAsk
NotificationList;Notifications;HubHomeNotifications
QuotaMeter;Quota;HubHomeQuota|HubHomeQuotaPills|HubQuotaSubscription|HubHomeUsage|HubHomeUsageList
AgentCard;Agent card;HubAgentCard|HubAgentDetailPage|HubHomeAgents|HubHomeAgentsSection
ScheduleCalendar;Calendar;HubCalendarPage|HubCalendarPhone|HubHomeSchedule
PlanCard;Plan card;HubHomePlans|HubHomePlannable|HubHomePlanDetail|HubHomeNotStarted
PartCard;Part card;EntityCard|ProjectOverviewCard|HubHomeProjectCard
PartContract;Contract;ExplorePartDetail|ContractPanel|DetailsPanel|RelationshipsPanel
PageSpeed;Size and speed;MeasuresPanel
PrototypeCanvas;Design you can point at
CommentList;Comments
SettingRow;Setting;HubHomePreference|AppearanceSettings|AgentSettings|LinkedComputers
VaultRequest;Vault request;RequestReviewView|RequestsView
SecretForm;Add a card or password;CardEditor|EntryEditor
SecureBrowser;Take over a sign-in;PrivateBrowserReviewView
SpeakButton;Dictation;SpeechMicButton
FeedbackButton;Feedback;FeedbackWidget|FeedbackDialog|HubFeedbackOverlay`,
	'component'
);

const APP_FACTORIES = parseRows(
	`HomeFactory;Home numbers
TasksFactory;Tasks;TaskDetailFactory
SchedulesFactory;Schedules;RemindersFactory|ScheduledFactory
AgentsFactory;Agents
PrototypesFactory;Prototypes
ProjectsFactory;Projects;ProjectDetailFactory
TimelinesFactory;Timelines
PlansFactory;Plans and Wayfinder maps
SettingsFactory;Settings
SignInFactory;Sign-in;AuthDevicesFactory
VaultFactory;Vault requests;VaultRequestsFactory
ChatFactory;Chat
NotificationsFactory;Notifications
QuotaFactory;Quota
FeedbackFactory;Feedback`,
	'factory',
	'App'
);

const SERVER_FACTORIES = parseRows(
	`GatewayServerFactory;Front door;HubApiGatewayFactory
SignInServerFactory;Sign-in
TasksServerFactory;Tasks;TrackerOverviewFactory|PersonalApiFactory
SchedulesServerFactory;Schedules
AgentsServerFactory;Agents
ChatServerFactory;Chat
MessagesServerFactory;Sending messages for you;OutgoingDraftsFactory
DecisionsServerFactory;Questions for you
ModelsServerFactory;Which model to use
QuotaServerFactory;Quota
PrototypesServerFactory;Prototypes
TimelinesServerFactory;Timelines
PlansServerFactory;Plans and Wayfinder maps
ProjectsServerFactory;Projects
PartsServerFactory;Pages, components and factories;ExplorerFactory
SyncServerFactory;Device sync;AccountSyncFactory
NotificationsServerFactory;Notifications;PushNotificationsFactory
VaultServerFactory;Vault requests;CloudGrantsFactory
SecureBrowserServerFactory;Secure browser;ProtectedBrowserFactory
SpeechServerFactory;Speech to text;SpeechTranscriptionFactory
FeedbackServerFactory;Feedback
DownloadsServerFactory;App downloads;DownloadsFactory
ComputersServerFactory;Computers
MergesServerFactory;Merging code
BackupServerFactory;Backups`,
	'factory',
	'Server'
);

const BUILD_FACTORIES = parseRows(
	`DesignFactory;Design a part;UIDesignFactory|UiDesign
PlanFactory;Plan a part;UIPlanFactory|FactoryPlanFactory
BuildFactory;Build a part;UIBuildFactory|FactoryBuildFactory
TestFactory;Test a part`,
	'factory',
	'Build tools'
);

/**
 * Plain-name and legacy `was` alias table for Hub pages, components, and factories.
 * Excludes prototype-only names that never existed in production code.
 */
export const HUB_PART_ALIASES: readonly HubPartAliasEntry[] = [
	...PAGES,
	...COMPONENTS,
	...APP_FACTORIES,
	...SERVER_FACTORIES,
	...BUILD_FACTORIES
];
