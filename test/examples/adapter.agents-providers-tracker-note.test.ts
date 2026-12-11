import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerNoteAdapter } from '../../src/adapters/agents-providers/TrackerNoteAdapter';
import { QaSyncError } from '../../src/core/agents-providers/QaSyncError';

type Call = readonly string[];

function makeRun(output: string) {
	const calls: Call[] = [];
	const run = async (args: readonly string[]) => {
		calls.push([...args]);
		return output;
	};
	return { calls, run };
}

async function captureError(action: () => Promise<unknown>): Promise<unknown> {
	try {
		await action();
	} catch (caught) {
		return caught;
	}
	return undefined;
}

const listing = JSON.stringify([
	{ id: 'aaaaaa1234', title: 'A', agent: 'demo', status: 'open' },
	{ id: 'bbbbbb', title: 'B', agent: 'demo', status: 'done' },
	{ id: 'cccccc', title: 'C', agent: 'demo', status: 'ignored' },
	{ id: 'dddddd', title: 'D', agent: 'demo', status: 'open', sensitive: true },
	{ id: 'eeeeee', title: 'E', agent: 'other', status: 'open' },
	{ id: 5, title: 'F', agent: 'demo', status: 'open' },
	{ id: 'gggggg', agent: 'demo', status: 'open' },
	{ id: 'hhhhhh', title: 'H', agent: 'demo', status: 'blocked' }
]);

test('openItems lists open, non-sensitive items of the configured agent with 6-character ids', async () => {
	const { calls, run } = makeRun(listing);
	const items = await new TrackerNoteAdapter({ agent: 'demo', run }).openItems();
	expect(items).toEqual([
		{ id: 'aaaaaa', title: 'A' },
		{ id: 'hhhhhh', title: 'H' }
	]);
	expect(calls.length).toBe(1);
	expect(calls[0]).toEqual(['list', '--agent', 'demo', '--json']);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-tracker-note',
			symbol: 'TrackerNoteAdapter.openItems',
			state: 'open-items-filtered',
			evidence: 'examples-cases',
			file: 'open-items-filtered.json'
		},
		[{ name: 'open listing filtered to agent items', input: listing, output: items }]
	);
});

test('openItems refuses non-array output and passes through unparseable output', async () => {
	const object = makeRun('{"items":[]}');
	const objectError = await captureError(() =>
		new TrackerNoteAdapter({ agent: 'demo', run: object.run }).openItems()
	);
	expect(objectError).toBeInstanceOf(QaSyncError);
	expect((objectError as Error).name).toBe('QaSyncError');
	expect((objectError as Error).message).toBe('Tracker returned unreadable output.');

	const text = makeRun('not json');
	const textError = await captureError(() =>
		new TrackerNoteAdapter({ agent: 'demo', run: text.run }).openItems()
	);
	expect(textError).toBeInstanceOf(SyntaxError);
	expect(textError).not.toBeInstanceOf(QaSyncError);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-tracker-note',
			symbol: 'TrackerNoteAdapter.openItems',
			state: 'unreadable-output',
			evidence: 'examples-cases',
			file: 'unreadable-output.json'
		},
		[
			{
				name: 'object output is refused',
				input: '{"items":[]}',
				error: 'Tracker returned unreadable output.'
			},
			{ name: 'non-json output is a SyntaxError', input: 'not json', error: 'SyntaxError' }
		]
	);
});

test('note runs tracker note for a valid id and text', async () => {
	const { calls, run } = makeRun('');
	const adapter = new TrackerNoteAdapter({ agent: 'demo', run });
	const first = await adapter.note('abc123', 'QA comment');
	const second = await adapter.note('abcdef123456', 'QA comment');
	expect(first).toBeUndefined();
	expect(second).toBeUndefined();
	expect(calls.length).toBe(2);
	expect(calls[0]).toEqual(['note', 'abc123', 'QA comment']);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-tracker-note',
			symbol: 'TrackerNoteAdapter.note',
			state: 'note-appended',
			evidence: 'examples-cases',
			file: 'note-appended.json'
		},
		[
			{ name: 'six-character id is accepted', input: ['abc123', 'QA comment'], output: null },
			{
				name: 'twelve-character id is accepted',
				input: ['abcdef123456', 'QA comment'],
				output: null
			}
		]
	);
});

test('note refuses ids outside 6-12 lowercase letters or digits', async () => {
	const ids = ['--help', 'abcde', 'abcdef1234567', 'ABC123', ''];
	const { calls, run } = makeRun('');
	const adapter = new TrackerNoteAdapter({ agent: 'demo', run });
	const errors: unknown[] = [];
	for (const id of ids) {
		errors.push(await captureError(() => adapter.note(id, 'x')));
	}
	for (const error of errors) {
		expect(error).toBeInstanceOf(QaSyncError);
		expect((error as Error).message).toBe('Invalid tracker item id.');
	}
	expect(calls.length).toBe(0);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-tracker-note',
			symbol: 'TrackerNoteAdapter.note',
			state: 'invalid-id',
			evidence: 'examples-cases',
			file: 'invalid-id.json'
		},
		ids.map((id) => ({
			name: `id "${id}" is refused`,
			input: id,
			error: 'Invalid tracker item id.'
		}))
	);
});

test('note refuses empty or option-like text', async () => {
	const { calls, run } = makeRun('');
	const adapter = new TrackerNoteAdapter({ agent: 'demo', run });
	const emptyError = await captureError(() => adapter.note('abc123', ''));
	const flagError = await captureError(() => adapter.note('abc123', '--flag'));
	expect(emptyError).toBeInstanceOf(QaSyncError);
	expect((emptyError as Error).message).toBe('Invalid tracker note.');
	expect(flagError).toBeInstanceOf(QaSyncError);
	expect((flagError as Error).message).toBe('Invalid tracker note.');
	expect(calls.length).toBe(0);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-tracker-note',
			symbol: 'TrackerNoteAdapter.note',
			state: 'invalid-note',
			evidence: 'examples-cases',
			file: 'invalid-note.json'
		},
		[
			{ name: 'empty note is refused', input: '', error: 'Invalid tracker note.' },
			{ name: 'option-like note is refused', input: '--flag', error: 'Invalid tracker note.' }
		]
	);
});
