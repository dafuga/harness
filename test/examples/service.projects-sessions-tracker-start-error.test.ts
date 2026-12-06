import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	awaitStartEvidence,
	trackerStartError
} from '../../src/services/projects-sessions/trackerStartError';
import type {
	TrackerDispatcherService,
	TrackerRunReceipt
} from '../../src/services/agents-providers/TrackerDispatcherService';

const unitId = 'service.projects-sessions-tracker-start-error';
const symbol = 'trackerStartError';

test('Redacts secrets and bounds the reason to 500 characters', () => {
	const redacted = trackerStartError('failed with token=abcdefgh12345');
	const long = trackerStartError('a'.repeat(600));
	expect(redacted).toEqual({
		type: 'startup-failed',
		pending: true,
		reason: 'failed with [redacted]'
	});
	expect(long.reason.length).toEqual(500);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'redacts-and-bounds-reason',
			evidence: 'examples-cases',
			file: 'redacts-and-bounds-reason.json'
		},
		[
			{
				name: 'secret token in the message is redacted',
				input: { message: 'failed with token=abcdefgh12345' },
				output: redacted
			},
			{
				name: 'a 600 character message is bounded to 500 characters',
				input: { message: 'a repeated 600 times' },
				output: long
			}
		]
	);
});

test('Records the wait and the thrown cause for a failed start', async () => {
	const waits = new Map<string, { token: string; reason: string }>();
	const dispatcher = { record: vi.fn(async () => undefined) };
	const run = { item_id: 'it1', auto_token: 'tok' } as unknown as TrackerRunReceipt;
	const thrown = { type: 'startup-failed', pending: true, reason: 'boom' } as const;
	const result = await awaitStartEvidence(
		{ waits, dispatcher: dispatcher as unknown as TrackerDispatcherService },
		run,
		thrown
	);
	expect(result).toBe(false);
	expect(waits.get('it1')).toEqual({
		token: 'tok',
		reason: 'waiting for host startup evidence: boom'
	});
	expect(dispatcher.record.mock.calls).toEqual([['it1', run, thrown]]);
	recordExampleCases(
		{
			unitId,
			symbol: 'awaitStartEvidence',
			state: 'thrown-start-records-evidence-wait',
			evidence: 'examples-cases',
			file: 'thrown-start-records-evidence-wait.json'
		},
		[
			{
				name: 'a thrown start records the wait with its cause',
				input: { itemId: 'it1', run, thrown },
				output: {
					returned: result,
					wait: waits.get('it1'),
					recorded: dispatcher.record.mock.calls
				}
			}
		]
	);
});

test('Only records the wait when nothing was thrown', async () => {
	const waits = new Map<string, { token: string; reason: string }>();
	const dispatcher = { record: vi.fn(async () => undefined) };
	const run = { item_id: 'it1', auto_token: 'tok' } as unknown as TrackerRunReceipt;
	const result = await awaitStartEvidence(
		{ waits, dispatcher: dispatcher as unknown as TrackerDispatcherService },
		run,
		undefined
	);
	expect(result).toBe(false);
	expect(waits.get('it1')?.reason).toEqual('waiting for host startup evidence');
	expect(dispatcher.record.mock.calls).toEqual([]);
	recordExampleCases(
		{
			unitId,
			symbol: 'awaitStartEvidence',
			state: 'no-thrown-cause-only-waits',
			evidence: 'examples-cases',
			file: 'no-thrown-cause-only-waits.json'
		},
		[
			{
				name: 'nothing thrown waits without a cause and does not record',
				input: { itemId: 'it1', run, thrownPresent: false },
				output: {
					returned: result,
					wait: waits.get('it1'),
					recorded: dispatcher.record.mock.calls
				}
			}
		]
	);
});
