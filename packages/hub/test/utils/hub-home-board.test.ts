import { afterEach, describe, expect, test, vi } from 'vitest';
import { parseLinkedHome } from '../../src/routes/api/hub-home/homeLivePayload';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import type {
	TrackerItemRecord,
	TrackerRunRecord
} from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker.types';
import { recordedTracker } from '../support/recordedTracker';
import { recordedMacAnswer } from '../support/recordedTrackerMac';
import { boardNow, boardSources, item, run } from '../support/homeBoardSources';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const overview = (items: TrackerItemRecord[], runs: TrackerRunRecord[] = []) =>
	buildHomeLiveOverview(boardSources(items, runs), boardNow);
const columns = (items: TrackerItemRecord[], runs: TrackerRunRecord[] = []) =>
	Object.fromEntries(overview(items, runs).board!.cards.map((c) => [c.row.itemId, c.column]));

describe('the board the linked Mac sends', () => {
	test('each task sits in the column its status and live run put it in', () => {
		expect(
			columns(
				[
					item('open1', { status: 'open' }),
					item('live1', { status: 'in_progress' }),
					item('stuck', { status: 'blocked', blocked_reason: 'waiting on live1' }),
					item('done1', { status: 'done' })
				],
				[run(1, 'live1')]
			)
		).toEqual({ open1: 'todo', live1: 'progress', stuck: 'blocked', done1: 'done' });
	});

	test('private, ignored and deleted tasks never reach the board or its counts', () => {
		const board = overview([
			item('secret', { status: 'open', sensitive: true }),
			item('skip', { status: 'ignored' as TrackerItemRecord['status'] }),
			item('gone', { status: 'open', deleted: true }),
			item('kept', { status: 'open' })
		]).board!;

		expect(board.cards.map((card) => card.row.itemId)).toEqual(['kept']);
		expect(board.counts).toEqual([
			{ project: 'harness', todo: 1, progress: 0, blocked: 0, done: 0 }
		]);
	});

	test('finished work older than a week is left out', () => {
		const updated_at = new Date(boardNow - 8 * 86_400_000).toISOString();
		expect(columns([item('old', { status: 'done', updated_at })])).toEqual({});
	});
});

describe('board card details', () => {
	test('a card links the newest pull request and says merged only when a note does', () => {
		const at = new Date(boardNow).toISOString();
		const link = (n: number) => `https://github.com/example/app/pull/${n}`;
		const [merged, open] = overview([
			item('a', {
				status: 'open',
				priority: 'urgent',
				notes_log: [
					{ at, text: `PR ${link(7)} open` },
					{ at, text: 'Merged PR #7 after checks.' }
				]
			}),
			item('b', {
				status: 'open',
				notes_log: [
					{ at, text: `PR ${link(3)} merged` },
					{ at, text: `Follow-up ${link(9)} in review` }
				]
			})
		]).board!.cards;

		expect(merged.pr).toEqual({ number: 7, url: link(7), merged: true });
		expect(open.pr).toEqual({ number: 9, url: link(9) });
		expect(merged.notes![0].text).toBe('Merged PR #7 after checks.');
	});

	test('a note that names the merged pull request by its link marks it merged', () => {
		const url = 'https://github.com/example-org/sample/pull/9';
		const at = new Date(boardNow).toISOString();
		const [card] = overview([
			item('linked', {
				status: 'done',
				notes_log: [{ at, text: `Merged ${url} after review.` }]
			})
		]).board!.cards;

		expect(card.pr).toEqual({ number: 9, url, merged: true });
	});

	test('automated notes never take the place of progress an owner noted', () => {
		const at = new Date(boardNow).toISOString();
		const notes = ['First step done.', 'watchdog context: sample', 'auto-launch: sample'];
		const [card] = overview([item('noted', { notes_log: notes.map((text) => ({ at, text })) })])
			.board!.cards;

		expect(card.notes!.map((note) => note.text)).toEqual(['First step done.']);
	});

	test('finished cards carry no notes', () => {
		const notes_log = [{ at: new Date(boardNow).toISOString(), text: 'All checks passed.' }];
		const [card] = overview([item('done1', { status: 'done', notes_log })]).board!.cards;
		expect(card.notes).toBeUndefined();
	});
});

test('a failed QA retest stays visible on its completed issue card', () => {
	const notes_log = [
		{
			at: new Date(boardNow).toISOString(),
			text: 'QA comment on example/app#2039\nFailed retest reported in QA.\nJessel: "Still broken"'
		}
	];
	const [card] = overview([item('done1', { status: 'done', notes_log })]).board!.cards;
	expect(card.row.title).toBe('Failed retest · Sample task done1');
	expect(card.notes?.[0].text).toContain('Still broken');
	const githubNote = {
		at: notes_log[0].at,
		text: 'GitHub comment by @tester: https://github.com/example/app/issues/2039#issuecomment-1\nFailed retest reported on GitHub.'
	};
	const [githubCard] = overview([item('done1', { status: 'done', notes_log: [githubNote] })]).board!
		.cards;
	expect(githubCard.row.title).toBe('Failed retest · Sample task done1');
});

describe('what the Hub accepts from a linked Mac', () => {
	const live = () =>
		overview([item('open1', { status: 'open' }), item('done1', { status: 'done' })]);
	/** The recorded Mac answer with this overview in it, as it travels. */
	async function parsed(liveOverview: unknown) {
		const tracker = recordedTracker();
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(Date.parse(tracker.recordedAt));
		const answer = await recordedMacAnswer(tracker);
		const sent = JSON.parse(JSON.stringify({ ...answer, liveOverview }));
		return (parseLinkedHome(sent) as { liveOverview?: ReturnType<typeof live> }).liveOverview;
	}

	test('a board arrives as the Mac built it', async () => {
		const sent = live();
		expect((await parsed(sent))!.board).toEqual(JSON.parse(JSON.stringify(sent.board)));
	});

	test('all 17 cards in one project column reach Hub in priority order', async () => {
		const many = Array.from({ length: 17 }, (_, index) =>
			item(`open${index}`, { status: 'open', priority: index === 16 ? 'urgent' : 'normal' })
		);
		const board = (await parsed(overview(many)))!.board!;

		expect(board.cards).toHaveLength(17);
		expect(board.cards[0]).toMatchObject({ priority: 'urgent', row: { itemId: 'open16' } });
		expect(board.counts[0].todo).toBe(17);
	});

	test('a board with a link outside GitHub pull requests is dropped, keeping the rows', async () => {
		const sent = live();
		sent.board!.cards[0].pr = { number: 1, url: 'https://evil.example/pull/1' };
		const result = (await parsed(sent))!;

		expect(result.board).toBeUndefined();
		expect(result.projects).toHaveLength(1);
	});

	test('an older Mac that sends no board is still read', async () => {
		const sent = live();
		delete sent.board;
		expect((await parsed(sent))!.projects).toHaveLength(1);
	});
});
