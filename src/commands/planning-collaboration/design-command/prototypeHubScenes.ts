import { comparisonCss } from './prototypeComparisonMode';
import type { Page } from '@playwright/test';
import type { HubComponentScene, HubPageRecipe } from './prototypeReferenceCrops.types';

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
	states: ['default', 'empty', 'loading', 'unavailable', ...extra]
});
/** Connecting a device and confirming the email, which the prototype reaches as `conn:<state>`. */
const SIGN_IN_STATES = `approve refused expired wrong done email emailsent emailwrong`.split(' ');

export const HUB_PAGE_RECIPES: HubPageRecipe[] = [
	page('HomePage', 'home', [...FILL, 'go:home'], ['busy']),
	page('TasksPage', 'tasks', [...FILL, 'go:tasks'], ['busy']),
	page('SchedulesPage', 'reminders', [...FILL, 'go:reminders']),
	page('AgentsPage', 'agents', [...FILL, 'go:agents']),
	page('ComputersPage', 'computers', [...FILL, 'go:computers'], ['pool-status']),
	page('ProjectsPage', 'projects', [...FILL, 'go:projects'], ['code']),
	page('PlatformsPage', 'platforms', [...FILL, 'go:projects', 'xp:Harness', 'xk:Plat']),
	page('PlansPage', 'plans', [...FILL, 'go:plans']),
	page('PrototypePage', 'prototype', [...FILL, 'proto:p1']),
	page('AppPage', 'app', [...FILL, 'app:TrellisPilot:staging']),
	page('VaultPage', 'vault', [...FILL, 'go:vault']),
	page('SettingsPage', 'settings', [...FILL, 'go:settings']),
	page('AboutPage', 'about', ['about']),
	page('SignInPage', 'signin', ['newdev'], SIGN_IN_STATES)
];

/** States a page reaches by its own actions rather than the shared four. */
export const HUB_STATE_ACTIONS: Record<string, string[]> = {
	busy: ['pstate:busy'],
	'pool-status': ['pstate:pool-status'],
	...Object.fromEntries(SIGN_IN_STATES.map((state) => [state, ['conn:' + state]])),
	code: ['pstate:filled', 'xp:Harness', 'xk:Code']
};

/** The 43 components of the final prototype, in its own order. */
export const HUB_PARTS = `AppShell PageHeader SearchWindow ScopeSwitch DetailPanel ListRow ListGroup
NumberTile StatusLabel UndoMessage EmptyMessage TaskCard TaskBoard StepList ChoiceList DraftCard
ImageCard WayfinderMap TimelinePlayer ChatWindow MessageBubble MessageBox ScheduleCalendar
PlatformMatrix PlatformBadges PartContract PageSpeed PrototypeCanvas SpotPicker CommentList
AppWindow BrowserBar CompareView VaultRequest SecretForm SecureBrowser SpeakButton CommitDiffView
LabelOverlayToggle NeedsReviewBox ItemCard Meter Picker`.split(/\s+/);

type Setup = [setup: string[], clickSelectors: string[]];
const HOME: Setup = [['joined', 'pstate:filled', 'go:home'], []];
const COMMITS = ['pstate:filled', 'go:projects', 'part:Harness:TaskCard', 'ptab:history'];
const COMPARE = [...COMMITS, 'hcgo:Harness:TaskCard'];
/** Parts the prototype's own map (PSC) has no working address for. */
const OWN_SETUPS: Record<string, Setup> = {
	AppShell: HOME,
	NeedsReviewBox: HOME,
	ItemCard: [['pstate:filled', 'go:plans', 'plan:p2'], []],
	UndoMessage: [['pstate:filled', 'go:tasks', 'done:tk189'], []],
	LabelOverlayToggle: [['pstate:filled', 'proto:p1'], []]
};
/** States that need their own way in, on top of loading, empty and unavailable. */
const EXTRA_STATES: Record<string, Record<string, Setup>> = {
	ListGroup: { 'compare-open': [COMPARE, []] },
	CommitDiffView: {
		'compare-open': [COMPARE, ['[data-a="hcpick:23e1b99"]', '[data-a="hcpick:825c339"]']]
	},
	Picker: { 'sheet-open': [['pstate:filled', 'proto:p1', 'pvmenu:plat'], []] }
};

function literal<T>(html: string, name: string): T {
	const from = html.indexOf(`const ${name}=`);
	const end = html.indexOf(';\n', from);
	if (from < 0 || end < 0) throw new Error(`Prototype has no ${name} map`);
	return JSON.parse(html.slice(from + name.length + 7, end)) as T;
}

/** One scene per component and state, from the prototype's own maps of how to reach each part. */
export function hubComponentScenes(html: string): HubComponentScene[] {
	const own = { ...literal<Record<string, Setup>>(html, 'PSC'), ...OWN_SETUPS };
	const unused = literal<Record<string, Record<string, string>>>(html, 'CSNA');
	return HUB_PARTS.flatMap((part) => {
		const found = own[part];
		if (!found) return [];
		const scene = (state: string, [setup, clickSelectors]: Setup, then: string[] = []) => ({
			id: `${part}-${state}`,
			page: pageOf(setup),
			setup,
			clickSelectors,
			then,
			parts: [part],
			state
		});
		const plain = ['loading', 'empty', 'unavailable'].filter((state) => !unused[part]?.[state]);
		return [
			scene('default', found),
			...plain.map((state) => scene(state, found, [`cstate:${part}:${state}`])),
			...Object.entries(EXTRA_STATES[part] ?? {}).map(([state, way]) => scene(state, way))
		];
	});
}

function pageOf(setup: string[]): string {
	const route = setup
		.filter((act) => act.startsWith('go:'))
		.pop()
		?.slice(3);
	if (route) return route;
	return setup.some((act) => act.startsWith('app:')) ? 'app' : 'prototype';
}

/**
 * Brings one scene on screen in a fresh page: the scene before leaves dialogs, toasts and states
 * behind. `press` runs the prototype's own actions.
 */
export async function openHubScene(
	page: Page,
	scene: HubComponentScene,
	press: (page: Page, actions: string[]) => Promise<void>
): Promise<void> {
	await page.reload({ waitUntil: 'load' });
	await page.addStyleTag({ content: comparisonCss });
	// Left out of page comparisons as a design-only control, yet a listed component of its own.
	if (scene.parts.includes('LabelOverlayToggle'))
		await page.addStyleTag({ content: '[data-a="pvlbl"]{display:inline-flex!important}' });
	await press(page, scene.setup);
	for (const selector of scene.clickSelectors ?? []) {
		const target = page.locator(selector).first();
		await target.click({ timeout: 2000 }).catch(() => undefined);
	}
	await press(page, scene.then ?? []);
}

export const HUB_FALLBACK_SELECTORS: Record<string, string> = {
	AppShell: '#shell',
	UndoMessage: '#toast',
	LabelOverlayToggle: '[data-a="pvlbl"]'
};
