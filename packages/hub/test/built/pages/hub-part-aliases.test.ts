import { expect, test } from 'vitest';
import { resolveCanonicalHubPart, resolveHubPart } from '../../../src/built/pages/hubPartAliases';
import { readLiveProjectParts } from '../../../src/lib/explorer/readLiveProjectParts';

const live = readLiveProjectParts(process.cwd(), 'Harness');

test('resolveHubPart retains registered IDs for current live pages, components, and factories', () => {
	expect(resolveHubPart(live.pages, 'page', 'HubTasksDuetPage')).toMatchObject({
		status: 'resolved',
		registeredId: 'HubTasksDuetPage',
		canonicalName: 'TasksPage',
		matchedBy: 'registered'
	});
	expect(resolveHubPart(live.components, 'component', 'TaskRow')).toMatchObject({
		status: 'resolved',
		registeredId: 'TaskRow',
		canonicalName: 'TaskCard',
		matchedBy: 'registered'
	});
	expect(resolveHubPart(live.factories, 'factory', 'AuthDevicesFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'AuthDevicesFactory',
		canonicalName: 'SignInFactory',
		matchedBy: 'registered'
	});
});

const named = (...names: string[]) => names.map((name) => ({ name }));
const legacy = {
	pages: named('HubTasksDuetPage', 'HubRemindersPage', 'HubScheduledPage'),
	components: named('TaskRow'),
	factories: named(
		'AuthDevicesFactory',
		'ExplorerFactory',
		'VaultRequestsFactory',
		'CloudGrantsFactory',
		'HomeFactory',
		'SettingsFactory',
		'PersonalApiFactory',
		'TrackerOverviewFactory',
		'RemindersFactory',
		'ScheduledFactory'
	)
};

test('registered server factories take precedence over one or multiple legacy mappings', () => {
	for (const name of ['VaultServerFactory', 'TasksServerFactory']) {
		expect(resolveHubPart(live.factories, 'factory', name)).toMatchObject({
			status: 'resolved',
			registeredId: name,
			matchedBy: 'registered'
		});
	}
});

test('resolveHubPart resolves new plain names to legacy registered IDs without renaming them', () => {
	expect(resolveHubPart(legacy.pages, 'page', 'TasksPage')).toMatchObject({
		status: 'resolved',
		registeredId: 'HubTasksDuetPage',
		canonicalName: 'TasksPage'
	});
	expect(resolveHubPart(legacy.components, 'component', 'TaskCard')).toMatchObject({
		status: 'resolved',
		registeredId: 'TaskRow',
		canonicalName: 'TaskCard'
	});
	expect(resolveHubPart(legacy.factories, 'factory', 'SignInFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'AuthDevicesFactory',
		canonicalName: 'SignInFactory'
	});
	expect(resolveHubPart(legacy.factories, 'factory', 'PartsServerFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'ExplorerFactory',
		canonicalName: 'PartsServerFactory'
	});
	expect(resolveHubPart(legacy.factories, 'factory', 'VaultFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'VaultRequestsFactory',
		canonicalName: 'VaultFactory'
	});
	expect(resolveHubPart(legacy.factories, 'factory', 'VaultServerFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'CloudGrantsFactory',
		canonicalName: 'VaultServerFactory'
	});
	expect(resolveHubPart(legacy.factories, 'factory', 'Home')).toMatchObject({
		status: 'resolved',
		registeredId: 'HomeFactory',
		canonicalName: 'HomeFactory'
	});
	expect(resolveHubPart(legacy.factories, 'factory', 'Settings')).toMatchObject({
		status: 'resolved',
		registeredId: 'SettingsFactory',
		canonicalName: 'SettingsFactory'
	});
});

test('resolveHubPart resolves legacy was names forward-compatibly once plain names are registered', () => {
	const futurePages = [{ name: 'TasksPage' }, { name: 'SchedulesPage' }];
	const futureComponents = [{ name: 'TaskCard' }, { name: 'DetailPanel' }];
	const futureFactories = [
		{ name: 'SignInFactory' },
		{ name: 'TasksFactory' },
		{ name: 'TasksServerFactory' },
		{ name: 'PartsServerFactory' }
	];

	expect(resolveHubPart(futurePages, 'page', 'HubTasksDuetPage')).toMatchObject({
		status: 'resolved',
		registeredId: 'TasksPage',
		canonicalName: 'TasksPage',
		matchedBy: 'alias'
	});
	expect(resolveHubPart(futureComponents, 'component', 'TaskRow')).toMatchObject({
		status: 'resolved',
		registeredId: 'TaskCard',
		matchedBy: 'alias'
	});
	expect(resolveHubPart(futureFactories, 'factory', 'AuthDevicesFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'SignInFactory',
		matchedBy: 'alias'
	});
	expect(resolveHubPart(futureFactories, 'factory', 'TrackerOverviewFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'TasksServerFactory',
		matchedBy: 'alias'
	});
	expect(resolveHubPart(futureFactories, 'factory', 'PersonalApiFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'TasksServerFactory',
		matchedBy: 'alias'
	});
	expect(resolveHubPart(futureFactories, 'factory', 'TaskDetailFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'TasksFactory',
		matchedBy: 'alias'
	});
});

test('resolveHubPart refuses ambiguous factory names across App and Server even if only one side is live', () => {
	const cases: [string, string[]][] = [
		['Tasks', ['TasksFactory', 'TasksServerFactory']],
		['Task', ['TasksFactory', 'TasksServerFactory']],
		['Quota', ['QuotaFactory', 'QuotaServerFactory']],
		['Sign-in', ['SignInFactory', 'SignInServerFactory']],
		['SignIn', ['SignInFactory', 'SignInServerFactory']],
		['Vault', ['VaultFactory', 'VaultServerFactory']],
		['Vault requests', ['VaultFactory', 'VaultServerFactory']],
		['Notifications', ['NotificationsFactory', 'NotificationsServerFactory']],
		['Schedules', ['SchedulesFactory', 'SchedulesServerFactory']],
		['Plans', ['PlansFactory', 'PlansServerFactory']],
		['Feedback', ['FeedbackFactory', 'FeedbackServerFactory']]
	];
	for (const [query, candidates] of cases) {
		expect(resolveHubPart(live.factories, 'factory', query)).toEqual({
			status: 'ambiguous',
			query,
			reason: 'app-server-ambiguity',
			candidates
		});
	}
});

test('resolveHubPart refuses merged plain names while multiple legacy registered parts remain live', () => {
	expect(resolveHubPart(legacy.pages, 'page', 'SchedulesPage')).toEqual({
		status: 'ambiguous',
		query: 'SchedulesPage',
		reason: 'multiple-matches',
		candidates: ['HubRemindersPage', 'HubScheduledPage']
	});
	expect(resolveHubPart(legacy.factories, 'factory', 'TasksServerFactory')).toEqual({
		status: 'ambiguous',
		query: 'TasksServerFactory',
		reason: 'multiple-matches',
		candidates: ['PersonalApiFactory', 'TrackerOverviewFactory']
	});
	expect(resolveHubPart(legacy.factories, 'factory', 'SchedulesFactory')).toEqual({
		status: 'ambiguous',
		query: 'SchedulesFactory',
		reason: 'multiple-matches',
		candidates: ['RemindersFactory', 'ScheduledFactory']
	});
});

test('resolveHubPart preserves canonical-name precedence, normalization, and plural forms without collisions', () => {
	const colliding = [{ name: 'Tasks' }, { name: 'TasksFactory' }, { name: 'TasksServerFactory' }];
	expect(resolveHubPart(colliding, 'factory', 'Tasks')).toMatchObject({
		status: 'resolved',
		registeredId: 'Tasks',
		matchedBy: 'registered'
	});
	expect(resolveHubPart(live.factories, 'factory', 'PlanFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'PlanFactory'
	});
	expect(resolveHubPart(live.factories, 'factory', 'PlansFactory')).toMatchObject({
		status: 'resolved',
		registeredId: 'PlansFactory'
	});
	expect(resolveHubPart(live.pages, 'page', '  tasks-page  ')).toMatchObject({
		status: 'resolved',
		registeredId: 'HubTasksDuetPage'
	});
	expect(resolveHubPart(live.components, 'component', 'task_cards')).toMatchObject({
		status: 'resolved',
		registeredId: 'TaskRow'
	});
	expect(resolveHubPart(live.factories, 'factory', 'sign in factories')).toMatchObject({
		status: 'resolved',
		registeredId: 'AuthDevicesFactory'
	});
	expect(resolveHubPart(live.components, 'component', 'IconActions')).toMatchObject({
		status: 'resolved',
		registeredId: 'IconAction'
	});
});

test('resolveCanonicalHubPart excludes prototype-only names from production alias lookup', () => {
	for (const protoOnly of [
		'ChessMoveBoard',
		'PlanScreenshots',
		'HubNotificationsPanel',
		'QueuedWorkPanel',
		'VaultAddForm',
		'VaultTakeOverWindow'
	]) {
		expect(resolveCanonicalHubPart('component', protoOnly).status).toBe('not-found');
	}
});
