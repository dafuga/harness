import { describe, expect, test } from 'vitest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import {
	homeItemArea,
	isOwnerHomeItem
} from '../../../reports/src/lib/projects-sessions/hub-home/homeItemArea';
import { askChatAgents } from '../../../reports/src/lib/projects-sessions/hub-home/homeOpenAsks';
import { isIncludedItem } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewPrivacy';
import { projectOverviewSnapshot } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewSnapshot';
import type { TrackerItemRecord } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';
import { boardNow, boardSources, item, run } from '../support/homeBoardSources';

const options = [
	{ label: 'Yes', effect: 'Go ahead', recommended: true as const },
	{ label: 'No', effect: 'Leave it' }
];
const asking = { status: 'blocked' as const, needs_daniel: true, question: 'Go ahead?', options };
const due = new Date(boardNow + 3_600_000).toISOString();
const ignored = 'ignored' as TrackerItemRecord['status'];

/** Work and personal items side by side; the last three personal ones may never be described. */
const items = [
	item('work-task', { status: 'in_progress' }),
	item('work-ask', asking),
	item('work-plan', { kind: 'plan' }),
	item('work-due', { due }),
	item('home-task', { agent: 'personal', status: 'in_progress' }),
	item('home-ask', { agent: 'dad', ...asking }),
	item('home-plan', { agent: 'family', kind: 'plan' }),
	item('home-due', { agent: 'personal-errands', due }),
	item('home-secret', { agent: 'personal', sensitive: true, ...asking }),
	item('home-ignored', { agent: 'personal', status: ignored }),
	item('home-gone', { agent: 'dad', deleted: true, ...asking })
];
const runs = [run(1, 'work-task'), run(2, 'home-task'), run(3, 'home-secret')];
const sources = {
	...boardSources(items, runs),
	machines: [{ node: 'studio-mac', status: 'ok' as const }]
};
const withheld = /home-(secret|ignored|gone)/;
const snapshot = () => buildHomeSnapshot(sources, noProviders, boardNow);
const live = () => buildHomeLiveOverview(sources, boardNow);

describe('the one rule that names an area', () => {
	test('personal and family agents are personal; every other agent, and none, is work', () => {
		expect(['personal', 'Personal-errands', 'dad', 'family'].map(homeItemArea)).toEqual(
			Array(4).fill('personal')
		);
		expect(['harness', 'cos', 'dadbot', '', null, undefined].map(homeItemArea)).toEqual(
			Array(6).fill('work')
		);
	});

	test('the owner rule is the shared card rule, widened only by personal items', () => {
		const flags: Partial<TrackerItemRecord>[] = [
			{},
			{ sensitive: true },
			{ deleted: true },
			{ status: ignored }
		];
		for (const agent of ['harness', 'personal', 'dad', '', null])
			for (const flag of flags) {
				const record = item('one', { agent, ...flag });
				const asWork =
					homeItemArea(agent) === 'personal' ? { ...record, agent: 'harness' } : record;
				expect(isOwnerHomeItem(record), JSON.stringify({ agent, flag })).toBe(
					isIncludedItem(asWork)
				);
			}
		expect(isIncludedItem(item('one', { agent: 'personal' }))).toBe(false);
	});
});

describe('the owner’s Home snapshot', () => {
	test('agents and open asks hold work and personal ones, each marked with its area', () => {
		const home = snapshot();

		expect(home.agents.map(({ id, area, state }) => [id, area, state])).toEqual([
			['dad', 'personal', 'needs-you'],
			['harness', 'work', 'needs-you'],
			['personal', 'personal', 'working'],
			['family', 'personal', 'idle'],
			['personal-errands', 'personal', 'idle']
		]);
		expect(home.openAsks!.map(({ itemId, agentId, area }) => [itemId, agentId, area])).toEqual([
			['home-ask', 'dad', 'personal'],
			['work-ask', 'harness', 'work']
		]);
		expect(askChatAgents([], home.openAsks!).map(({ id, area }) => [id, area])).toEqual([
			['dad', 'personal'],
			['harness', 'work']
		]);
	});

	test('a private, ignored or deleted personal item is never described', () => {
		expect(JSON.stringify(snapshot())).not.toMatch(withheld);
		expect(JSON.stringify(live())).not.toMatch(withheld);
	});

	test('plans, the schedule and the project directory stay work only', () => {
		const home = snapshot();

		expect(home.plans.map((plan) => plan.id)).toEqual(['work-plan']);
		expect(home.projectDirectory!.map((project) => project.name)).toEqual(['harness']);
		expect([...home.scheduled, ...(home.overdue ?? [])].map((entry) => entry.id)).toEqual([
			'work-due'
		]);
	});

	test('the overview that can be shared still holds no personal project', () => {
		const shared = projectOverviewSnapshot(sources, boardNow);

		expect(snapshot().overview).toEqual(shared);
		expect(shared.status === 'ready' && shared.projects.map((card) => card.agent)).toEqual([
			'harness'
		]);
		expect(JSON.stringify(shared)).not.toMatch(/home-|personal|dad|family/);
	});

	test('fifty agents of each area are listed, so personal ones crowd no work agent out', () => {
		const many = [
			...Array.from({ length: 55 }, (_, index) => item(`w${index}`, { agent: `project-${index}` })),
			...['personal', 'dad', 'family'].map((agent) => item(agent, { agent }))
		];
		const { agents } = buildHomeSnapshot(boardSources(many, []), noProviders, boardNow);

		expect(agents.filter((agent) => agent.area === 'work')).toHaveLength(50);
		expect(agents.filter((agent) => agent.area === 'personal')).toHaveLength(3);
	});
});

describe('the live overview a linked Mac answers its owner', () => {
	test('board cards, projects and sessions hold personal ones, marked with their area', () => {
		const overview = live();
		const areas = Object.fromEntries(
			overview.board!.cards.map((card) => [card.row.itemId, card.area])
		);

		expect(areas).toEqual({
			'work-task': 'work',
			'work-ask': 'work',
			'work-plan': 'work',
			'work-due': 'work',
			'home-task': 'personal',
			'home-ask': 'personal',
			'home-plan': 'personal',
			'home-due': 'personal'
		});
		expect(
			Object.fromEntries(overview.projects.map((project) => [project.agent, project.area]))
		).toEqual({
			harness: 'work',
			personal: 'personal',
			dad: 'personal',
			family: 'personal',
			'personal-errands': 'personal'
		});
		expect(overview.machines[0].sessions!.map(({ title, area }) => [title, area])).toEqual([
			['Sample task work-task', 'work'],
			['Sample task home-task', 'personal']
		]);
	});

	test('a personal run is listed and counted; only the private one stays hidden', () => {
		const overview = live();

		expect(overview.hiddenRuns).toBe(1);
		expect(overview.runningAgentCount).toBe(2);
		expect(overview.machines[0].agentCount).toBe(3);
	});

	test('one project name is counted apart for each area', () => {
		const board = buildHomeLiveOverview(
			boardSources(
				[item('a', { project: 'house' }), item('b', { agent: 'personal', project: 'house' })],
				[]
			),
			boardNow
		).board!;

		expect(board.counts).toEqual([
			{ project: 'house', area: 'work', todo: 1, progress: 0, blocked: 0, done: 0 },
			{ project: 'house', area: 'personal', todo: 1, progress: 0, blocked: 0, done: 0 }
		]);
	});
});
