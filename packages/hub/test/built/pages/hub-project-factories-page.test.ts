import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubProjectFactoriesPage from '../../../src/built/pages/HubProjectFactoriesPage.svelte';
import {
	isWiredApiFactory,
	isWiredCommandFactory,
	isWiredFactory
} from '../../../src/lib/explorer/readFactoryMetadata';
import { readLiveProjectParts } from '../../../src/lib/explorer/readLiveProjectParts';

test('readLiveProjectParts reads live domain factories, excludes legacy page factories, and links Used by', () => {
	const snapshot = readLiveProjectParts(process.cwd(), 'Harness');
	expect(snapshot.source).toBe('live');
	const names = snapshot.factories.map((f) => f.name);
	expect(names).toContain('ExplorerFactory');
	expect(names).toContain('TasksFactory');
	expect(names).toContain('FeedbackFactory');
	expect(names).toContain('UIBuildFactory');
	expect(names.some((n) => /^Hub[A-Z].*PageFactory$|^HubPagesShellFactory$/.test(n))).toBe(false);

	const explorer = snapshot.factories.find((f) => f.name === 'ExplorerFactory')!;
	expect(explorer.status).toBe('Complete');
	expect(explorer.usedBy).toContain('HubProjectFactoriesPage');
	const routes = {
		AccountSyncFactory: ['/api/sync/v1/[...path]'],
		CloudGrantsFactory: ['/api/cloud-grants/[action]'],
		DownloadsFactory: ['/downloads/[asset]'],
		HubApiGatewayFactory: ['/api/[...path]'],
		OutgoingDraftsFactory: ['/api/outgoing-drafts'],
		PersonalApiFactory: ['/api/hub-personal'],
		ProtectedBrowserFactory: ['/api/protected-browser'],
		PrototypesFactory: ['/api/prototypes/[plan]'],
		QuotaFactory: ['/api/quota'],
		SpeechTranscriptionFactory: ['/api/speech'],
		TimelinesFactory: [
			'/api/timelines/[design]',
			'/api/timelines/[design]/play',
			'/api/timelines/[design]/compare'
		],
		TrackerOverviewFactory: ['/api/tracker-overview', '/api/tracker-overview/deliveries']
	};
	for (const [name, usedBy] of Object.entries(routes)) {
		expect(
			snapshot.factories.find((f) => f.name === name),
			name
		).toMatchObject({
			usedBy,
			status: 'Complete'
		});
		expect(isWiredApiFactory(name), name).toBe(true);
	}
	expect(snapshot.factories.find((f) => f.name === 'PrototypeFactory')?.usedBy).toEqual([
		'Harness CLI'
	]);
	expect(isWiredCommandFactory('PrototypeFactory')).toBe(true);
	expect(isWiredApiFactory('PrototypeFactory')).toBe(false);
	expect(isWiredFactory('ChatFactory')).toBe(true);
	expect(isWiredApiFactory('ChatFactory')).toBe(false);
	expect(isWiredCommandFactory('ChatFactory')).toBe(false);
	expect(isWiredFactory('UnknownServerFactory')).toBe(false);
	expect(snapshot.factories.filter((f) => f.usedBy.length === 0)).toEqual([]);
	expect(snapshot.factories.filter((f) => f.status !== 'Complete')).toEqual([]);
	expect(snapshot.counts.completeFactories).toBe(snapshot.counts.factories);
	expect(snapshot.components.filter((c) => c.usedBy.length === 0)).toEqual([]);
	expect(snapshot.components.find((c) => c.name === 'FeedbackWidget')?.usedBy).toContain(
		'HubFeedbackOverlay'
	);
	expect(snapshot.components.find((c) => c.name === 'HubAppShell')?.usedBy).toEqual(
		expect.arrayContaining(['/explore', 'HubTasksRouteView'])
	);
	const tasks = readFileSync(
		new URL('../../../src/routes/tasks/+page.svelte', import.meta.url),
		'utf8'
	);
	expect(tasks).toContain(
		"import HubTasksRouteView from '../../components/projects-sessions/HubTasksRouteView.svelte'"
	);
	expect(tasks).toContain('<HubTasksRouteView />');
});

test('HubProjectFactoriesPage renders Hub operations and Build pipeline sections with counts and Used by', () => {
	const snapshot = readLiveProjectParts(process.cwd(), 'Harness');
	const { body } = render(HubProjectFactoriesPage, {
		props: { project: snapshot.project, factories: snapshot.factories }
	});
	expect(body).toContain('Factories');
	expect(body).toContain('Hub operations');
	expect(body).toContain('Build pipeline');
	expect(body).toContain('ExplorerFactory');
	expect(body).toContain('TasksFactory');
	expect(body).toContain('Used by: HubTasksDuetPage');
});
