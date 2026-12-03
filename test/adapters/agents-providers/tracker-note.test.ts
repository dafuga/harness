import { expect, test } from 'vitest';
import { TrackerNoteAdapter } from '../../../src/adapters/agents-providers/TrackerNoteAdapter';

test('TrackerNoteAdapter includes completed owners and excludes sensitive items', async () => {
	const calls: (readonly string[])[] = [];
	const row = (id: string, extra: object = {}) => ({
		...{ id, title: id, agent: 'demo', status: 'open' },
		...extra
	});
	const tracker = new TrackerNoteAdapter({
		agent: 'demo',
		run: async (args) => {
			calls.push(args);
			return JSON.stringify([
				row('aaaaaa1234'),
				row('bbbbbb', { status: 'done' }),
				row('cccccc', { sensitive: true }),
				row('dddddd', { agent: 'other' })
			]);
		}
	});
	await expect(tracker.commentItems()).resolves.toEqual([
		{ id: 'aaaaaa1234', title: 'aaaaaa1234' },
		{ id: 'bbbbbb', title: 'bbbbbb', done: true }
	]);
	await tracker.note('aaaaaa', 'QA comment');
	expect(calls.at(-1)).toEqual(['note', 'aaaaaa', 'QA comment']);
	await expect(tracker.note('--help', 'x')).rejects.toThrow('Invalid tracker item id');
	await expect(tracker.note('aaaaaa', '--flag')).rejects.toThrow('Invalid tracker note');
});

test('a failed staging retest on a stale blocked issue reaches Chief of Staff once', async () => {
	const calls: (readonly string[])[] = [];
	const notes = [{ at: '2026-12-01T19:31:34Z', text: 'blocked: waiting for staging retest' }];
	const text = 'QA comment on acme/app#2039\nJessel: "The Plan Manager does not open on staging"';
	const tracker = new TrackerNoteAdapter({
		agent: 'demo',
		run: async (args) => {
			calls.push(args);
			if (args[0] === 'show') {
				return JSON.stringify({
					status: 'blocked',
					blocked_reason: 'waiting for staging retest',
					runs: [],
					notes_log: notes
				});
			}
			if (args[0] === 'note') notes.push({ at: '2026-12-03T16:13:08Z', text: args[2] });
			return '';
		}
	});
	const comment = { at: Date.parse('2026-12-03T16:13:08Z'), failedRetest: true };
	await tracker.note('aaaaaa', text, comment);
	await tracker.note('aaaaaa', text, comment);
	expect(calls.filter(([verb]) => verb === 'note')).toHaveLength(1);
	expect(calls).toContainEqual([
		'alert',
		'aaaaaa',
		expect.stringMatching(/Failed retest.*stale block reason/i)
	]);
});
