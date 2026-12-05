import { describe, expect, test } from 'vitest';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import { boardView } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeBoardView';
import {
	boardCardTime,
	boardComputerName,
	boardModel
} from '../../../reports/src/components/projects-sessions/hub-home/hubHomeBoardText';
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

describe('card words', () => {
	test('models and computers read as names, and unknown ones are kept as recorded', () => {
		expect(boardModel('claude-sonnet-5-5:high')).toBe('Sonnet 5.5');
		expect(boardModel('gpt-6.2-sol')).toBe('Sol 6.2');
		expect(boardModel('local-model:low')).toBe('local-model');
		expect(boardModel(null)).toBeNull();
		expect(boardComputerName('daniel-primary-mbp')).toBe('Primary Mac');
		expect(boardComputerName('studio-mac')).toBe('studio-mac');
	});

	test('an ETA in the past says so instead of showing a stale time', () => {
		const [card] = boardView(live(), [], all).columns[2].cards;
		const due = new Date(boardNow - 60_000).toISOString();

		expect(boardCardTime({ ...card, due }, boardNow)).toBe('ETA passed');
		expect(boardCardTime({ ...card, due: null }, boardNow)).toMatch(/^Started \d\d:\d\d$/);
	});
});
