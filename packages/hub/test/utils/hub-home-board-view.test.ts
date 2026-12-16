import { describe, expect, test } from 'vitest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	boardComputer,
	boardSessions,
	boardView
} from '../../../reports/src/components/projects-sessions/hub-home/hubHomeBoardView';
import {
	boardCardTime,
	boardComputerName,
	boardModel,
	boardTime,
	boardTitle,
	scrubInternal,
	tidyTitle
} from '../../../reports/src/components/projects-sessions/hub-home/hubHomeBoardText';
import type { HomeOpenAsk } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { boardNow, boardSources, item, run } from '../support/homeBoardSources';

const all = { project: '', search: '' };
const live = () =>
	buildHomeLiveOverview(
		boardSources(
			[
				item('waiting', { title: 'Write the guide', agent: 'docs' }),
				item('working', { status: 'in_progress' }),
				item('stuck', { status: 'blocked', priority: 'urgent', blocked_reason: 'waiting' }),
				item('asking', { status: 'blocked', priority: 'low', needs_daniel: true }),
				item('shipped', { status: 'done' })
			],
			[
				run(1, 'working'),
				run(2, 'asking', { state: 'finished', ended_at: boardNow }),
				run(3, 'shipped', { state: 'finished', ended_at: boardNow })
			]
		),
		boardNow
	);
const ask = (itemId: string, since: string): HomeOpenAsk => ({
	itemId,
	agentId: 'harness',
	agentName: 'harness',
	title: `Question on ${itemId}`,
	question: 'Which one?',
	options: [],
	since
});
const totals = (view: ReturnType<typeof boardView>) => view.columns.map((entry) => entry.total);
const ids = (view: ReturnType<typeof boardView>, column: string) =>
	view.columns.find((entry) => entry.id === column)!.cards.map((card) => card.row.itemId);

describe('Needs you and Waiting', () => {
	test('Needs you comes first and holds only open questions, longest wait first', () => {
		const asks = [ask('later', '2026-11-28T18:00:00Z'), ask('asking', '2026-11-28T09:00:00Z')];
		const view = boardView(live(), asks, all);

		expect(view.columns.map((entry) => entry.label)).toEqual([
			'Needs you',
			'To do',
			'In progress',
			'Waiting',
			'Done'
		]);
		expect(ids(view, 'needs')).toEqual(['asking', 'later']);
		expect(ids(view, 'waiting')).toEqual(['stuck']);
		expect(totals(view)).toEqual([2, 1, 1, 1, 1]);
	});

	test('a blocked task without an open question waits; it never needs you', () => {
		const view = boardView(live(), [], all);

		expect(ids(view, 'needs')).toEqual([]);
		expect(ids(view, 'waiting')).toEqual(['stuck', 'asking']);
	});

	test('Waiting does not count a question that is listed under Needs you', () => {
		const sent = live();
		/** The Mac counted the asking item under blocked but its card fell past the limit. */
		sent.board!.cards = sent.board!.cards.filter((card) => card.row.itemId !== 'asking');
		const view = boardView(sent, [ask('asking', '2026-11-28T09:00:00Z')], all);

		expect(ids(view, 'needs')).toEqual(['asking']);
		expect(view.columns.find((entry) => entry.id === 'waiting')!.total).toBe(1);
	});
});

describe('the columns Home draws', () => {
	test('a project filter and a search narrow every column', () => {
		const docs = boardView(live(), [], { project: 'docs', search: '' });
		expect(docs.columns.map((entry) => entry.total)).toEqual([0, 1, 0, 0, 0]);
		const found = boardView(live(), [], { project: '', search: 'GUIDE' });
		expect(ids(found, 'todo')).toEqual(['waiting']);
		expect(found.columns.map((entry) => entry.total)).toEqual([0, 1, 0, 0, 0]);
	});

	test('project chips count unfinished work, busiest first', () => {
		const view = boardView(live(), [], all);
		expect(view.projects).toEqual([
			{ name: 'harness', total: 3 },
			{ name: 'docs', total: 1 }
		]);
		expect(view.open).toBe(4);
		expect(view.partial).toBe(false);
	});

	test('tasks counted but not sent stay in the column total', () => {
		const sent = live();
		sent.board!.counts.find((count) => count.project === 'harness')!.done = 40;

		const done = boardView(sent, [], all).columns.find((entry) => entry.id === 'done')!;
		expect([done.cards.length, done.total]).toEqual([1, 40]);
	});

	test('an older Mac draws one card per task and says how many it did not list', () => {
		const old = live();
		delete old.board;
		const view = boardView(old, [], all);

		expect(view.partial).toBe(true);
		expect(ids(view, 'progress')).toEqual(['working']);
		expect(ids(view, 'done')).toEqual(['shipped']);
		const listed = view.columns.flatMap((entry) => entry.cards.map((card) => card.row.itemId));
		expect(new Set(listed).size).toBe(listed.length);
		const open = old.projects.reduce((sum, project) => sum + project.counts.open, 0);
		expect(view.unlistedOpen).toBe(open - ids(view, 'todo').length);
	});

	test('with no linked Mac only the questions are listed', () => {
		const view = boardView(undefined, [ask('asking', '2026-11-28T09:00:00Z')], all);
		expect(view.columns.map((entry) => entry.total)).toEqual([1, 0, 0, 0, 0]);
		expect(view.partial).toBe(false);
	});
});

describe('the stats strip and card words', () => {
	test('running sessions are split by model family, with private ones counted', () => {
		const overview = buildHomeLiveOverview(
			boardSources(
				[item('a'), item('b'), item('c', { sensitive: true })],
				[run(1, 'a'), run(2, 'b', { model: 'gpt-6.2-sol' }), run(3, 'c')]
			),
			boardNow
		);
		expect(boardSessions(overview)).toEqual({
			total: 3,
			detail: '1 Claude · 1 Codex · 1 private'
		});
		expect(boardSessions(undefined)).toEqual({ total: 0, detail: 'Nothing running' });
	});

	test('a computer shows reported CPU, RAM and active work, and drops stale readings', () => {
		const machine = { name: 'studio-mac', status: 'busy' as const };
		const loaded = {
			...machine,
			agentCount: 0,
			testRunnerCount: 2,
			reasons: ['Memory pressure is elevated'],
			resources: {
				loadOne: 9,
				cores: 8,
				ramAvailableMB: 4096,
				ramTotalMB: 16384,
				memoryPressure: 'warn' as const
			}
		};

		expect(boardComputer(loaded)).toMatchObject({
			word: 'Busy',
			cpu: { value: '9 load / 8 cores', filled: 100 },
			ram: { value: '12 / 16 GB used', filled: 75 },
			pressure: 'Elevated pressure',
			activity: '0 sessions'
		});
		expect(boardComputer({ ...loaded, agentCount: 1 }).activity).toBe('1 session');
		expect(boardComputer({ ...machine, remoteRuns: 2 }).activity).toBe('2 sessions');
		expect(boardComputer(machine)).toMatchObject({
			cpu: null,
			ram: null,
			activity: 'Sessions unavailable'
		});
		expect(boardComputer({ ...loaded, status: 'offline' })).toMatchObject({
			word: 'Offline',
			cpu: null,
			ram: null,
			pressure: undefined,
			activity: '0 sessions'
		});
	});
});

describe('card words', () => {
	test('models and computers read as names, and unknown ones are kept as recorded', () => {
		expect(boardModel('claude-sonnet-5-5:high')).toBe('Sonnet 5.5');
		expect(boardModel('gpt-6.2-sol')).toBe('Sol 6.2');
		expect(boardModel('local-model:low')).toBe('local-model');
		expect(boardModel(null)).toBeNull();
		expect(boardComputerName('daniel-primary-mbp')).toBe('Primary Mac');
		expect(boardComputerName('studio-mac')).toBe('studio-mac');
	});

	test('titles drop Tracker chrome and excerpts drop internal ids', () => {
		expect(tidyTitle('Original title: Fix the thing')).toBe('Fix the thing');
		expect(tidyTitle('BuildFlexity : Keep going')).toBe('BuildFlexity: Keep going');
		expect(boardTitle('Original title: Fix the thing')).toBe('Fix the thing');
		expect(scrubInternal('001797421572678-000000-dcnuc3 not delivered to the run')).toBe(
			'not delivered to the run'
		);
		expect(scrubInternal('e8fd6ee57b. Releasing overlap for ggzes1')).toBe(
			'Releasing overlap for ggzes1'
		);
	});

	test('a date states its year only outside the year being viewed', () => {
		const now = Date.parse('2026-12-16T12:00:00Z');
		expect(boardTime('2026-12-01T09:00:00Z', now)).not.toContain('2026');
		expect(boardTime('2025-12-01T09:00:00Z', now)).toContain('2025');
	});

	test('an ETA in the past says so instead of showing a stale time', () => {
		const [card] = boardView(live(), [], all).columns[2].cards;
		const due = new Date(boardNow - 60_000).toISOString();

		expect(boardCardTime({ ...card, due }, boardNow)).toBe('ETA passed');
		expect(boardCardTime({ ...card, due: null }, boardNow)).toMatch(/^Started \d\d:\d\d$/);
	});
});
