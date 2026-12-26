import type { ProjectCategory, ProjectPart } from './ProjectsFactory.types';
import type { ProjectPartGroup } from './projectPartGroups.types';
export type { ProjectPartGroup } from './projectPartGroups.types';

const PAGE_GROUPS: Record<string, string> = {
	HomePage: 'Home and navigation',
	TasksPage: 'Tasks, plans and schedules',
	SchedulesPage: 'Tasks, plans and schedules',
	PlansPage: 'Tasks, plans and schedules',
	AgentsPage: 'Agents, chat and models',
	ComputersPage: 'Computers',
	ProjectsPage: 'Projects, prototypes and parts',
	PlatformsPage: 'Projects, prototypes and parts',
	PrototypePage: 'Projects, prototypes and parts',
	AppPage: 'Projects, prototypes and parts',
	VaultPage: 'Vault and protected browser',
	BrowsersPage: 'Vault and protected browser',
	SettingsPage: 'Sign-in, devices and sync',
	SignInPage: 'Sign-in, devices and sync',
	QuietHoursPage: 'Sign-in, devices and sync'
};

const COMPONENT_GROUPS: readonly [string, readonly string[]][] = [
	['Layout', ['AppShell', 'PageHeader']],
	[
		'Cards',
		[
			'NumberTile',
			'TaskCard',
			'DraftCard',
			'ImageCard',
			'TimelineCard',
			'MessageBubble',
			'AgentCard',
			'PlanCard',
			'PlatformCard',
			'ItemCard',
			'PartCard',
			'PartContract',
			'VaultRequest',
			'PhoneApproval',
			'NeedsReviewBox'
		]
	],
	[
		'Inputs',
		[
			'Picker',
			'SearchWindow',
			'ScopeSwitch',
			'ChoiceList',
			'MessageBox',
			'SpotPicker',
			'VersionPicker',
			'SettingRow',
			'SecretForm',
			'SpeakButton',
			'LabelOverlayToggle',
			'PlatformPicker'
		]
	],
	[
		'Lists',
		[
			'ListRow',
			'ListGroup',
			'TaskBoard',
			'StepList',
			'NotificationList',
			'ScheduleCalendar',
			'SchedulesCalendar',
			'SchedulesJobs',
			'PlatformMatrix',
			'CommentList',
			'HistoryList',
			'ScreenshotCaseRow',
			'UnitTestRow',
			'TestRunList',
			'PlansBeingBuilt',
			'OpenBranches'
		]
	],
	[
		'Badges & labels',
		[
			'StatusLabel',
			'UndoMessage',
			'EmptyMessage',
			'PlatformBadges',
			'CommentBadge',
			'CommitBadge',
			'BuildBadge',
			'TestStatusBadge'
		]
	],
	[
		'Windows & panels',
		[
			'DetailPanel',
			'WayfinderMap',
			'TimelinePlayer',
			'ScreenGallery',
			'ChatWindow',
			'PrototypeCanvas',
			'AppWindow',
			'BrowserBar',
			'CompareView',
			'FactorySplit',
			'VaultViews',
			'PlatformBreakdown',
			'ContainerBrowserView',
			'SecureBrowser',
			'PrivateBrowserViewer',
			'CommitDiffView',
			'PartInspectorSheet',
			'TestBreakdownSheet',
			'DesignMatchView'
		]
	],
	['Meters', ['Meter', 'QuotaMeter', 'LoadMeter', 'PageSpeed', 'BuildProgress']]
];

const FACTORY_GROUPS: readonly [string, RegExp][] = [
	[
		'Building and testing',
		/^(TestFactory|LandFactory|UIRefineFactory|FactoryDesignFactory|FactoryReferenceCheckFactory|UIPlanFactory|PlanFactory|DesignFactory|BuildFactory|FactoryBuildFactory|FactoryPlanFactory|UIBuildFactory|UIDesignFactory|UiDesign|PrototypeFactory)$/
	],
	['Vault and protected browser', /^(Vault|ProtectedBrowser|SecureBrowser|CloudGrants)/],
	[
		'Tasks, plans and schedules',
		/^(Task|Plan|Timeline|Decision|TrackerOverview|Schedule|Reminder)/
	],
	['Agents, chat and models', /^(Agent|Chat|Message|OutgoingDraft|Model|Quota|Speech)/],
	[
		'Projects, prototypes and parts',
		/^(Project|Explorer|App|Platform|Part|Prototype|Compare|Comment|Download|BuildStatus|Merges)/
	],
	['Computers', /^Computer/],
	[
		'Sign-in, devices and sync',
		/^(SignIn|AuthDevice|AccountSync|Sync|Setting|PushNotification|Notification|Personal|Backup)/
	],
	['Search, home and the gateway', /^(Gateway|HubApiGateway|Search|Home|Feedback)/]
];

const DOMAIN_ORDER: readonly string[] = [
	'Home and navigation',
	'Shared by many pages',
	'Building and testing',
	'Tasks, plans and schedules',
	'Agents, chat and models',
	'Projects, prototypes and parts',
	'Vault and protected browser',
	'Computers',
	'Sign-in, devices and sync',
	'Search, home and the gateway',
	'Shown from the chat or the bell',
	'Other'
];

const COMPONENT_ORDER: readonly string[] = [...COMPONENT_GROUPS.map(([name]) => name), 'Others'];

function stemGroup(id: string): string {
	const word = (id.match(/^[A-Z][a-z]+/) ?? [id])[0].replace(/s$/, '');
	return word === 'Offline' ? 'Download' : word;
}

function componentGroup(id: string): string {
	return COMPONENT_GROUPS.find(([, names]) => names.includes(id))?.[0] ?? 'Others';
}

function factoryGroup(id: string): string {
	return FACTORY_GROUPS.find(([, pattern]) => pattern.test(id))?.[0] ?? 'Other';
}

function partGroupTitle(part: ProjectPart, category: ProjectCategory, isCatalog: boolean): string {
	if (category === 'Components') return componentGroup(part.id);
	if (!isCatalog) return stemGroup(part.id);
	if (category === 'Factories') return factoryGroup(part.id);
	return PAGE_GROUPS[part.id] ?? 'Other';
}

function hasWork(part: ProjectPart): boolean {
	return !!part.work && part.work.running + part.work.queued > 0;
}

/** @pure Group project parts into prototype domain/component sections in canonical order. */
export function groupProjectParts(
	parts: readonly ProjectPart[],
	category: ProjectCategory,
	isCatalog: boolean
): ProjectPartGroup[] {
	const buckets = new Map<string, ProjectPart[]>();
	for (const part of parts) {
		const title = partGroupTitle(part, category, isCatalog);
		const list = buckets.get(title);
		if (list) list.push(part);
		else buckets.set(title, [part]);
	}
	const order = category === 'Components' ? COMPONENT_ORDER : DOMAIN_ORDER;
	const rank = (title: string) => {
		const index = order.indexOf(title);
		return index < 0 ? 99 : index;
	};
	return [...buckets.entries()]
		.sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
		.map(([title, list]) => ({
			id: `${category}:${title}`,
			title,
			parts: list,
			workCount: list.filter(hasWork).length
		}));
}
