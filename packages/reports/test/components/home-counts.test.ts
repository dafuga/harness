import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from 'vitest';
import { render } from 'svelte/server';
import AgentCard from '../../src/components/projects-sessions/hub-home/AgentCard.svelte';
import HomePage from '../../src/components/projects-sessions/hub-home/HomePage.svelte';
import NumberTile from '../../src/components/projects-sessions/hub-home/NumberTile.svelte';
import PlanCard from '../../src/components/projects-sessions/hub-home/PlanCard.svelte';
import { homePageData } from '../../src/components/projects-sessions/hub-home/homePageData';
import { planCard } from '../../src/lib/projects-sessions/hub-home/PlansFactory';
import type { HomeView } from '../../src/components/projects-sessions/hub-home/hubHomeView.types';
import { view as baseView } from './hub-personal-workspace.fixture';

function counts(values: unknown, running = 0) {
	const projects = [{ counts: values, running, rows: [] }];
	const view = {
		openAsks: [],
		agents: [],
		trackerConnected: true,
		computers: { snapshot: { liveOverview: { projects } } }
	} as unknown as HomeView;
	return homePageData(view, null, 'work');
}
test('incomplete Tracker counts stay unknown while confirmed zero remains visible', () => {
	expect(counts({ blocked: 1 }).taskCount).toBeNull();
	expect(counts({ blocked: 2, open: -1, in_progress: 0 }).taskCount).toBeNull();
	expect(counts({ blocked: 1, open: 2, in_progress: 3 }).taskCount).toBe(6);
	expect(counts({ blocked: 0, open: 0, in_progress: 0 }).taskCount).toBe(0);
	expect(counts(undefined, NaN).runningCount).toBeNull();
});
test.each([NaN, Infinity, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])(
	'does not display invalid count %s',
	(number) => {
		const html = render(NumberTile, {
			props: { id: 'tasks', label: 'Tasks', number, status: 'ready', open: () => {} }
		}).body;
		expect(html).toContain('Unavailable');
		expect(html).not.toContain('ready');
	}
);
test('HomePage summary separates due reminders and running count with spaces around middot', () => {
	const html = render(HomePage, {
		props: {
			firstName: 'Daniel',
			view: {
				...baseView,
				trackerConnected: true,
				computers: {
					snapshot: {
						agents: [],
						liveOverview: {
							readAt: '2026-12-20T00:00:00Z',
							projects: [
								{
									agent: 'harness',
									counts: { blocked: 0, open: 1, in_progress: 2 },
									running: 2,
									rows: []
								}
							],
							machines: [],
							hiddenRuns: 0,
							omittedRows: 0
						}
					}
				}
			} as unknown as HomeView,
			scope: 'work',
			personal: null,
			navigate: () => {},
			openVault: () => {},
			openReply: () => {}
		}
	}).body;
	expect(html).toMatch(/reminders? due\s+·\s+2 running/);
});
const homeCallbacks = {
	firstName: 'Daniel',
	scope: 'work' as const,
	personal: null,
	navigate: () => {},
	openVault: () => {},
	openReply: () => {}
};
test('HomePage formats lowercase project and agent slugs for display', () => {
	const row = { key: 'k1', itemId: 'i1', title: 'Run check', state: 'running', computer: 'mac' };
	const ask = {
		itemId: 'a1',
		agentId: 'buildflexity',
		agentName: 'buildflexity',
		title: 'Check deploy',
		question: 'Ready?',
		since: '2026-12-20T00:00:00Z',
		options: []
	};
	const liveOverview = {
		readAt: '2026-12-20T00:00:00Z',
		projects: [
			{ agent: 'harness', counts: { blocked: 0, open: 1, in_progress: 1 }, running: 1, rows: [row] }
		],
		machines: [],
		hiddenRuns: 0,
		omittedRows: 0
	};
	const view = {
		...baseView,
		openAsks: [ask],
		trackerConnected: true,
		computers: { snapshot: { agents: [], liveOverview } }
	} as unknown as HomeView;
	const homeHtml = render(HomePage, { props: { ...homeCallbacks, view } }).body;
	expect(homeHtml).toContain('BuildFlexity');
	expect(homeHtml).toContain('Harness · mac');
});
test('PlanCard and AgentCard format lowercase project and agent slugs for display', () => {
	const pHtml = render(PlanCard, {
		props: {
			card: planCard(
				{
					id: 'p1',
					title: 'Ship',
					project: 'elan',
					state: 'draft',
					total: 1,
					done: 0,
					steps: [],
					updatedAt: ''
				},
				[]
			),
			open: () => {}
		}
	}).body;
	expect(pHtml).toContain('data-field="project">Élan<');
	const aHtml = render(AgentCard, {
		props: {
			agent: {
				id: 'buildflexity',
				name: 'buildflexity',
				area: 'work',
				activity: '',
				followsLabel: '',
				status: { tone: 'needs', label: 'Needs you' }
			},
			source: { model: 'gemini-helium:high', machine: 'mac', state: 'needs-you' }
		}
	}).body;
	expect(aHtml).toContain('>BuildFlexity<');
	expect(aHtml).toContain('Gemini Helium · Needs you');
	const vaultSource = readFileSync(
		resolve(
			import.meta.dirname,
			'../../src/components/projects-sessions/hub-home/VaultPage.svelte'
		),
		'utf8'
	);
	const vaultCss = readFileSync(
		resolve(import.meta.dirname, '../../src/components/projects-sessions/hub-home/VaultPage.css'),
		'utf8'
	);
	expect(vaultSource).not.toMatch(/#241905/i);
	expect(vaultCss).not.toMatch(/#241905/i);
	expect(vaultCss).toContain('var(--hx-color-primary-contrast)');
});

test('HomePage renders loading, unavailable, and empty states instead of Unavailable tiles', () => {
	const loadingHtml = render(HomePage, {
		props: { ...homeCallbacks, view: baseView, loading: true }
	}).body;
	expect(loadingHtml).toContain('Loading…');
	expect(loadingHtml).toContain('oh-skel-card');
	expect(loadingHtml).not.toContain('data-home-tile=');

	const unavailableView = {
		...baseView,
		overview: { status: 'unavailable' },
		trackerConnected: false,
		reminders: null,
		agents: [],
		openAsks: []
	} as unknown as HomeView;
	const errorHtml = render(HomePage, {
		props: { ...homeCallbacks, view: unavailableView, scope: 'both', retry: () => {} }
	}).body;
	expect(errorHtml).toContain('This page could not load');
	expect(errorHtml).toContain('The main Mac is not answering. Your tasks are safe.');
	expect(errorHtml).toContain('Try again');
	expect(errorHtml).not.toContain('data-home-tile=');

	const emptyView = {
		...baseView,
		overview: { status: 'ready', machines: [], projects: [], liveSessions: 0 },
		trackerConnected: true,
		reminders: [],
		agents: [],
		openAsks: []
	} as unknown as HomeView;
	const emptyHtml = render(HomePage, {
		props: { ...homeCallbacks, view: emptyView, scope: 'work' }
	}).body;
	expect(emptyHtml).toContain('Nothing to do');
	expect(emptyHtml).toContain('New tasks and reminders will show here.');
	expect(emptyHtml).not.toContain('data-home-tile=');
});
