import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerNoteAdapter } from '../../src/adapters/agents-providers/TrackerNoteAdapter';
import { QaSyncError } from '../../src/core/agents-providers/QaSyncError';

const SYMBOL = 'TrackerNoteAdapter';

test('Lists open and completed comment targets for its agent', async () => {
	const rows = [
		{ id: 'abc123def', title: 'QA', agent: 'app', status: 'open' },
		{ id: 'ddd444', title: 'Closed', agent: 'app', status: 'done' },
		{ id: 'zzz999', title: 'Other', agent: 'other', status: 'open' },
		{ id: 'sss111', title: 'Private fixture', agent: 'app', status: 'open', sensitive: true },
		{ id: 'iii222', title: 'Ignored', agent: 'app', status: 'ignored' },
		{ id: 'rrr333', title: 'Removed', agent: 'app', status: 'open', deleted: true }
	];
	const run = vi.fn(async () => JSON.stringify(rows));
	const items = await new TrackerNoteAdapter({ agent: 'app', run }).commentItems();
	expect(items).toEqual([
		{ id: 'abc123def', title: 'QA' },
		{ id: 'ddd444', title: 'Closed', done: true }
	]);
	expect(run).toHaveBeenCalledWith(['list', '--agent', 'app', '--status', 'all', '--json']);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-tracker-note',
			symbol: SYMBOL,
			state: 'lists-only-open-items-of-the-agent',
			evidence: 'examples-cases',
			file: 'lists-only-open-items-of-the-agent.json'
		},
		[
			{
				name: 'open and completed items are listed with their full ids',
				input: { agent: 'app', rows },
				output: items
			}
		]
	);
});

test('Rejects tracker output that is not a list', async () => {
	const run = vi.fn(async () => '{}');
	const adapter = new TrackerNoteAdapter({ agent: 'app', run });
	await expect(adapter.commentItems()).rejects.toBeInstanceOf(QaSyncError);
	await expect(adapter.commentItems()).rejects.toThrow('Tracker returned unreadable output.');
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-tracker-note',
			symbol: SYMBOL,
			state: 'rejects-non-array-output',
			evidence: 'examples-cases',
			file: 'rejects-non-array-output.json'
		},
		[
			{
				name: 'object output from the tracker is refused',
				input: { agent: 'app', stdout: '{}' },
				error: 'Tracker returned unreadable output.'
			}
		]
	);
});

test('Appends a note to a valid item id', async () => {
	const run = vi.fn(async () => '');
	const result = await new TrackerNoteAdapter({ agent: 'app', run }).note(
		'abc123',
		'retest passed'
	);
	expect(run).toHaveBeenCalledWith(['note', 'abc123', 'retest passed']);
	expect(result).toBeUndefined();
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-tracker-note',
			symbol: SYMBOL,
			state: 'appends-note-with-valid-id',
			evidence: 'examples-cases',
			file: 'appends-note-with-valid-id.json'
		},
		[
			{
				name: 'note with retest text on abc123 is sent to the tracker',
				input: { id: 'abc123', text: 'retest passed' },
				output: { undefinedResponse: result === undefined }
			}
		]
	);
});

test('Rejects an invalid item id or note text', async () => {
	const run = vi.fn(async () => '');
	const adapter = new TrackerNoteAdapter({ agent: 'app', run });
	await expect(adapter.note('ABC', 'x')).rejects.toThrow('Invalid tracker item id.');
	await expect(adapter.note('abc123', '--flag')).rejects.toThrow('Invalid tracker note.');
	await expect(adapter.note('abc123', '')).rejects.toThrow('Invalid tracker note.');
	expect(run).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-tracker-note',
			symbol: SYMBOL,
			state: 'rejects-invalid-id-or-note',
			evidence: 'examples-cases',
			file: 'rejects-invalid-id-or-note.json'
		},
		[
			{
				name: 'uppercase item id is refused',
				input: { id: 'ABC', text: 'x' },
				error: 'Invalid tracker item id.'
			},
			{
				name: 'note text starting with a dash is refused',
				input: { id: 'abc123', text: '--flag' },
				error: 'Invalid tracker note.'
			},
			{
				name: 'empty note text is refused',
				input: { id: 'abc123', text: '' },
				error: 'Invalid tracker note.'
			}
		]
	);
});
