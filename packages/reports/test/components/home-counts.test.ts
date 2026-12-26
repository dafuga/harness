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

test('Home joins review, model and Wayfinder counts by work item only', () => {
	const ask = {
		itemId: 'review',
		agentId: 'harness',
		agentName: 'harness',
		title: 'Inspect changes',
		question: 'Review the plan (abcdef123456)?',
		options: [],
		since: '2026-12-20T00:00:00Z',
		attachments: [{ kind: 'doc', title: 'Plan', id: 'a'.repeat(64), bytes: 1 }]
	};
	const row = {
		itemId: ask.itemId,
		title: ask.title,
		model: 'gpt-6.3-astra:medium',
		map: 'https://github.com/example/project/issues/1',
		mapProgress: { done: 3, total: 8, working: 1, blocked: 0 }
	};
	const liveOverview = { projects: [], board: { cards: [{ row }] } };
	const view = {
		...baseView,
		openAsks: [ask, { ...ask, itemId: 'another', attachments: [] }],
		trackerConnected: true,
		computers: { snapshot: { agents: [], liveOverview } }
	} as unknown as HomeView;
	const html = render(HomePage, { props: { ...homeCallbacks, view } }).body;
	expect(html).toContain('Harness · Astra · needs you');
	expect(html).toContain('Harness · needs you');
	expect(html.match(/Needs review/g)).toHaveLength(1);
	expect(html.match(/data-field="map-progress"/g)).toHaveLength(1);
	expect(html).toContain('3 of 8 tickets done');
	expect(html).toContain('Open board');
	const personal = render(HomePage, { props: { ...homeCallbacks, view, scope: 'personal' } }).body;
	expect(personal).not.toMatch(/Inspect changes|Astra|Needs review|tickets done/);
});
