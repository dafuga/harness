import type { HubComponentScene, HubPageRecipe } from './prototypeReferenceCrops.types';

const BASE = ['default', 'empty', 'loading', 'unavailable'];
const FILL = ['pstate:filled'];
const page = (
	pageName: string,
	route: string,
	setup: string[],
	extra: string[] = []
): HubPageRecipe => ({
	pageName,
	route,
	setup,
	states: [...BASE, ...extra]
});
const scene = (
	key: `${string}@${string}`,
	setup: string[],
	parts: string[],
	extra: Partial<Pick<HubComponentScene, 'state' | 'clickSelectors'>> = {}
): HubComponentScene => {
	const [id, pageName] = key.split('@');
	return { id, page: pageName, setup, parts, ...extra };
};

export const HUB_PAGE_RECIPES: HubPageRecipe[] = [
	page('HomePage', 'home', [...FILL, 'go:home'], ['busy']),
	page('TasksPage', 'tasks', [...FILL, 'go:tasks'], ['busy']),
	page('SchedulesPage', 'reminders', [...FILL, 'go:reminders']),
	page('AgentsPage', 'agents', [...FILL, 'go:agents']),
	page('HubComputersPage', 'computers', [...FILL, 'go:computers'], ['pool-status']),
	page('ProjectsPage', 'projects', [...FILL, 'go:projects']),
	page('PlatformsPage', 'platforms', [...FILL, 'go:projects', 'xp:Harness', 'xk:Plat']),
	page('PlansPage', 'plans', [...FILL, 'go:plans']),
	page('PrototypePage', 'prototype', [...FILL, 'proto:p1']),
	page('AppPage', 'app', [...FILL, 'app:BuildFlexity:staging']),
	page('VaultPage', 'vault', [...FILL, 'go:vault']),
	page('SettingsPage', 'settings', [...FILL, 'go:settings']),
	page('SignInPage', 'signin', ['newdev'])
];

export const HUB_COMPONENT_SCENES: HubComponentScene[] = [
	scene(
		'home-main@home',
		['joined', 'undo', ...FILL, 'go:home'],
		['AppShell', 'PageHeader', 'NumberTile', 'ListGroup', 'ListRow', 'QuotaMeter']
	),
	scene('home-empty@home', ['pstate:empty', 'go:home'], ['EmptyMessage']),
	scene(
		'tasks-board@tasks',
		[...FILL, 'layout:board', 'go:tasks'],
		['TaskBoard', 'TaskCard', 'ScopeSwitch']
	),
	scene('tasks-selected@tasks', [...FILL, 'layout:board', 'go:tasks', 'task:bf189'], ['TaskCard'], {
		state: 'selected'
	}),
	scene('tasks-list@tasks', [...FILL, 'layout:list', 'go:tasks'], ['TaskBoard'], { state: 'list' }),
	scene(
		'task-bf189@tasks',
		[...FILL, 'go:tasks', 'task:bf189'],
		['DetailPanel', 'StepList', 'ChoiceList', 'MessageBubble', 'MessageBox', 'SpeakButton']
	),
	scene('task-chess@tasks', [...FILL, 'go:tasks', 'task:chess'], ['ChessBoard', 'DraftCard']),
	scene('task-wfmap@tasks', [...FILL, 'go:tasks', 'task:wfmap'], ['WayfinderMap']),
	scene('plan-p2@plans', [...FILL, 'go:plans', 'plan:p2'], ['ScreenGallery', 'ImageCard']),
	scene('plan-p7@plans', [...FILL, 'go:plans', 'plan:p7'], ['TimelineCard']),
	scene('schedules@reminders', [...FILL, 'go:reminders', 'rview:cal'], ['ScheduleCalendar']),
	scene('agents@agents', [...FILL, 'go:agents'], ['AgentCard', 'QuotaMeter']),
	scene('computers@computers', [...FILL, 'go:computers'], ['LoadMeter', 'StatusLabel']),
	scene('plans@plans', [...FILL, 'go:plans'], ['PlanCard']),
	scene(
		'projects-parts@projects',
		[...FILL, 'go:projects', 'xp:Harness', 'xk:Component'],
		['PartCard', 'BuildBadge', 'BuildProgress', 'CommitBadge', 'TestStatusBadge']
	),
	scene(
		'projects-platforms@platforms',
		[...FILL, 'go:projects', 'xp:Harness', 'xk:Plat'],
		['PlatformCard', 'PlatformMatrix', 'PlatformBadges']
	),
	scene(
		'part-detail-page@projects',
		[...FILL, 'go:projects', 'part:Harness:HomePage'],
		['PageSpeed', 'PlatformBadges', 'PartContract', 'TestRunList', 'DesignMatchView']
	),
	scene(
		'part-detail-comp@projects',
		[...FILL, 'go:projects', 'part:Harness:TaskCard'],
		[
			'PartDetailSheet',
			'PartContract',
			'CommitBadge',
			'BuildBadge',
			'TestStatusBadge',
			'TestRunList'
		]
	),
	scene(
		'part-detail-history@projects',
		[...FILL, 'go:projects', 'part:Harness:TaskCard', 'ptab:history'],
		['HistoryList']
	),
	scene(
		'part-detail-diff@projects',
		[...FILL, 'go:projects', 'part:Harness:TaskCard', 'ptab:history'],
		['CommitDiffView'],
		{
			clickSelectors: ['[data-a^="commit:"]']
		}
	),
	scene(
		'part-detail-spot@projects',
		[...FILL, 'go:projects', 'part:Harness:TaskCard', 'icgo:Harness:TaskCard'],
		['SpotPicker']
	),
	scene(
		'part-detail-comp-state@projects',
		[...FILL, 'go:projects', 'part:Harness:TaskCard'],
		['PartDetailSheet'],
		{ state: 'component-detail' }
	),
	scene(
		'part-detail-factory-state@projects',
		[...FILL, 'go:projects', 'part:Harness:TasksFactory'],
		['PartDetailSheet'],
		{ state: 'factory-detail' }
	),
	scene(
		'prototype-viewer@prototype',
		[...FILL, 'proto:p1'],
		['PrototypeCanvas', 'LabelOverlayToggle', 'PlatformPicker', 'CommentBadge', 'VersionPicker']
	),
	scene('prototype-comments@prototype', [...FILL, 'proto:p1', 'pvm:list'], ['CommentList']),
	scene(
		'prototype-labels@prototype',
		[...FILL, 'proto:p1', 'pvlbl'],
		['LabelOverlayToggle', 'PrototypeCanvas'],
		{ state: 'labels-on' }
	),
	scene('prototype-inspector@prototype', [...FILL, 'proto:p1'], ['PartInspectorSheet'], {
		clickSelectors: ['#pvc .page [data-m]']
	}),
	scene(
		'prototype-compare@prototype',
		[...FILL, 'proto:p1', 'pvlbl', 'cmp'],
		['CompareView', 'VersionPicker', 'DesignMatchView']
	),
	scene('prototype-compare-state@prototype', [...FILL, 'proto:p1', 'cmp'], ['CompareView'], {
		state: 'compare-open'
	}),
	scene('prototype-timeline@prototype', [...FILL, 'tlplay:p7:0'], ['TimelinePlayer']),
	scene('app-viewer@app', [...FILL, 'app:BuildFlexity:staging'], ['AppWindow', 'BrowserBar']),
	scene('vault-req@vault', [...FILL, 'go:vault', 'vreq:v1'], ['VaultRequest']),
	scene('vault-take@vault', [...FILL, 'go:vault', 'vtake:v1'], ['SecureBrowser']),
	scene('vault-secret@vault', [...FILL, 'go:vault', 'vscan'], ['SecretForm']),
	scene('settings-main@settings', [...FILL, 'go:settings'], ['SettingRow', 'FeedbackButton']),
	scene('search-modal@home', [...FILL, 'go:home', 'search'], ['SearchWindow']),
	scene(
		'chat-dock@home',
		[...FILL, 'go:home', 'chat:cos'],
		['ChatWindow', 'MessageBubble', 'MessageBox', 'SpeakButton']
	),
	scene('notifications@home', [...FILL, 'go:home', 'bell'], ['NotificationList']),
	scene('undo-toast@tasks', [...FILL, 'go:tasks', 'done:per27'], ['UndoMessage'])
];

export const HUB_FALLBACK_SELECTORS: Record<string, string> = {
	AppShell: '#shell',
	UndoMessage: '#toast',
	PartDetailSheet: '#panel',
	ImageCard: '[data-m="ScreenGallery"] img, .shot, [data-m="ScreenGallery"]'
};
