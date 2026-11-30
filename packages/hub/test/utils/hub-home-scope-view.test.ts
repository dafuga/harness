import { describe, expect, test } from 'vitest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import { boardView } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeBoardView';
import { emptyColumn } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeBoardText';
import {
	areaSplit,
	emptyArea,
	scopedHomeView,
	scopedLive
} from '../../../reports/src/components/projects-sessions/hub-home/hubHomeScopeView';
import type { HomeView } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeView.types';
import type {
	HomeAgent,
	HomeOpenAsk,
	HomeReminder
} from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type {
	HomeArea,
	HomeScope
} from '../../../reports/src/lib/projects-sessions/hub-home/homeScope.types';
import { boardNow, boardSources, item, run } from '../support/homeBoardSources';

const home = ['chores', 'family'];
/** The area is set here, so these tests do not depend on how a publisher decides it. */
function live() {
	const overview = buildHomeLiveOverview(
		boardSources(
			[
				item('draft', { agent: 'office' }),
				item('build', { agent: 'office', status: 'in_progress' }),
				item('release', { agent: 'office', status: 'blocked', needs_daniel: true }),
				item('bins', { agent: 'chores' }),
				item('garage', { agent: 'chores', status: 'in_progress' }),
				item('visit', { agent: 'family', status: 'blocked', needs_daniel: true }),
				item('permit', { agent: 'chores', status: 'done' })
			],
			[run(1, 'build'), run(2, 'garage')]
		),
		boardNow
	);
	const area = (name: string): HomeArea => (home.includes(name) ? 'personal' : 'work');
	for (const project of overview.projects) project.area = area(project.agent);
	for (const card of overview.board!.cards) card.area = area(card.project);
	for (const count of overview.board!.counts) count.area = area(count.project);
	return { ...overview, hiddenRuns: 1 };
}
const ask = (itemId: string, agentName: string, area?: HomeArea): HomeOpenAsk => ({
	itemId,
	agentId: agentName,
	agentName,
	...(area && { area }),
	title: `Question on ${itemId}`,
	question: 'Which one?',
	options: [],
	since: '2026-11-28T18:00:00Z'
});
const asks = [ask('release', 'office'), ask('visit', 'family', 'personal')];
const agent = (id: string, area?: HomeArea) => ({ id, name: id, area }) as HomeAgent;
const reminder = (itemId: string, group?: HomeArea) => ({ itemId, group }) as HomeReminder;
const view = (): HomeView =>
	({
		agents: [agent('cos'), agent('office', 'work'), agent('family', 'personal')],
		openAsks: asks,
		reminders: [reminder('standup', 'work'), reminder('bins', 'personal'), reminder('older')],
		quota: [],
		computers: { linked: 1, answered: 1, snapshot: { liveOverview: live() } },
		now: boardNow
	}) as unknown as HomeView;
const shown = (scope: HomeScope) => {
	const scoped = scopedHomeView(view(), scope);
	const board = boardView(scoped.computers?.snapshot?.liveOverview, scoped.openAsks, {
		project: '',
		search: '',
		tags: scope === 'both'
	});
	return { scoped, board };
};
const totals = (board: ReturnType<typeof boardView>) =>
	Object.fromEntries(board.columns.map((column) => [column.id, column.total]));
const cardIds = (board: ReturnType<typeof boardView>) =>
	board.columns.flatMap((column) => column.cards.map((card) => card.row.itemId)).sort();

describe('Home as the switch shows it', () => {
	test('Both keeps the view it was given', () => {
		const whole = view();
		expect(scopedHomeView(whole, 'both')).toBe(whole);
		const overview = live();
		expect(scopedLive(overview, 'both')).toBe(overview);
	});

	test('Work lists work agents, questions, reminders and tasks, and the counts follow', () => {
		const { scoped, board } = shown('work');
		expect(scoped.agents?.map((entry) => entry.id)).toEqual(['cos', 'office']);
		expect(scoped.openAsks.map((entry) => entry.itemId)).toEqual(['release']);
		expect(scoped.reminders?.map((entry) => entry.itemId)).toEqual(['standup']);
		expect(cardIds(board)).toEqual(['build', 'draft', 'release']);
		expect(totals(board)).toEqual({ needs: 1, todo: 1, progress: 1, waiting: 0, done: 0 });
		expect(board.projects).toEqual([{ name: 'office', total: 3 }]);
		expect(board.open).toBe(3);
	});

	test('Personal lists personal ones, a reminder without a group among them', () => {
		const { scoped, board } = shown('personal');
		expect(scoped.agents?.map((entry) => entry.id)).toEqual(['family']);
		expect(scoped.openAsks.map((entry) => entry.itemId)).toEqual(['visit']);
		expect(scoped.reminders?.map((entry) => entry.itemId)).toEqual(['bins', 'older']);
		expect(cardIds(board)).toEqual(['bins', 'garage', 'permit', 'visit']);
		expect(totals(board)).toEqual({ needs: 1, todo: 1, progress: 1, waiting: 0, done: 1 });
		expect(board.projects.map((entry) => entry.name)).toEqual(['chores', 'family']);
		expect(board.open).toBe(3);
	});

	test('the sum of Work and Personal is Both, column by column', () => {
		const [work, personal, both] = (['work', 'personal', 'both'] as const).map((scope) =>
			totals(shown(scope).board)
		);
		for (const column of Object.keys(both))
			expect([column, work[column] + personal[column]]).toEqual([column, both[column]]);
	});
});

describe('what every choice keeps', () => {
	test('computers, quota and the clock are shared by every choice', () => {
		const whole = view();
		const scoped = scopedHomeView(whole, 'personal');
		expect(scoped.quota).toBe(whole.quota);
		expect(scoped.now).toBe(whole.now);
		expect(scoped.computers?.snapshot?.liveOverview?.machines).toBe(
			whole.computers?.snapshot?.liveOverview?.machines
		);
	});

	test('a private run names no area, so only Work and Both count it', () => {
		const overview = live();
		expect(scopedLive(overview, 'work').hiddenRuns).toBe(1);
		expect(scopedLive(overview, 'personal').hiddenRuns).toBe(0);
		expect(scopedLive(overview, 'personal').projects.map((entry) => entry.agent)).toEqual([
			'chores',
			'family'
		]);
	});

	test('a Home that is still loading stays loading', () => {
		const loading = { ...view(), agents: null, reminders: null, computers: null };
		const scoped = scopedHomeView(loading, 'work');
		expect([scoped.agents, scoped.reminders, scoped.computers]).toEqual([null, null, null]);
	});
});

describe('tags and words', () => {
	test('every card carries its tag in Both and none under Work or Personal', () => {
		const tags = (scope: HomeScope) =>
			shown(scope).board.columns.flatMap((column) => column.cards.map((card) => card.tag));
		expect(new Set(tags('work'))).toEqual(new Set([undefined]));
		expect(new Set(tags('personal'))).toEqual(new Set([undefined]));
		const both = shown('both').board.columns.flatMap((column) => column.cards);
		expect(Object.fromEntries(both.map((card) => [card.row.itemId, card.tag]))).toEqual({
			release: 'work',
			visit: 'personal',
			draft: 'work',
			bins: 'personal',
			build: 'work',
			garage: 'personal',
			permit: 'personal'
		});
	});

	test('a question without a card takes the area of its question', () => {
		const lone = [ask('lone-work', 'office'), ask('lone-home', 'family', 'personal')];
		const board = boardView(undefined, lone, { project: '', search: '', tags: true });
		const needs = board.columns[0].cards;
		expect(needs.map((card) => [card.row.itemId, card.tag])).toEqual([
			['lone-work', 'work'],
			['lone-home', 'personal']
		]);
	});

	test('the split is named only where both kinds are listed together', () => {
		expect(areaSplit(asks, 'both')).toBe('1 work · 1 personal');
		expect(areaSplit(asks, 'work')).toBe('');
		expect(areaSplit([asks[0]], 'both')).toBe('');
		expect(areaSplit([], 'both')).toBe('');
	});

	test('an empty list names the area that is empty', () => {
		expect(emptyArea('personal', 'agents', 'No agents')).toBe('No personal agents');
		expect(emptyArea('both', 'agents', 'No agents')).toBe('No agents');
		expect(emptyColumn('todo', '', 'personal')).toBe('No personal tasks');
		expect(emptyColumn('needs', '', 'work')).toBe('No work tasks need you');
		expect(emptyColumn('todo', 'bins', 'personal')).toBe('No matching personal tasks');
		expect(emptyColumn('needs', '')).toBe('Nothing needs you');
		expect(emptyColumn('done', '')).toBe('Nothing here');
		expect(emptyColumn('done', 'bins')).toBe('No matching tasks');
	});
});
