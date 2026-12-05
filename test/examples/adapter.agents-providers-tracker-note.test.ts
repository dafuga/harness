import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerNoteAdapter } from '../../src/adapters/agents-providers/TrackerNoteAdapter';
import { QaSyncError } from '../../src/core/agents-providers/QaSyncError';

const unitId = 'adapter.agents-providers-tracker-note';
const symbol = 'TrackerNoteAdapter';

function recordState(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

async function failureOf(work: () => Promise<unknown>): Promise<unknown> {
	try {
		await work();
	} catch (caught) {
		return caught;
	}
	return undefined;
}

const trackerRows = [
	{ id: 'aaaaaa1234', title: 'A', agent: 'demo', status: 'open' },
	{ id: 'bbbbbb', title: 'B', agent: 'demo', status: 'done' },
	{ id: 'cccccc', title: 'C', agent: 'demo', status: 'ignored' },
	{ id: 'dddddd', title: 'D', agent: 'demo', status: 'open', sensitive: true },
	{ id: 'eeeeee', title: 'E', agent: 'other', status: 'open' },
	{ id: 5, title: 'F', agent: 'demo', status: 'open' },
	{ id: 'gggggg', agent: 'demo', status: 'open' },
	{ id: 'hhhhhh', title: 'H', agent: 'demo', status: 'blocked' }
];

test('openItems lists open non-sensitive items of the configured agent', async () => {
	const run = vi.fn(async (_args: readonly string[]) => JSON.stringify(trackerRows));
	const items = await new TrackerNoteAdapter({ agent: 'demo', run }).openItems();
	expect(items).toEqual([
		{ id: 'aaaaaa', title: 'A' },
		{ id: 'hhhhhh', title: 'H' }
	]);
	expect(run).toHaveBeenCalledTimes(1);
	expect(run).toHaveBeenCalledWith(['list', '--agent', 'demo', '--json']);
	recordState('open-items-filtered', [
		{
			name: 'open demo items keep six-character ids',
			input: { agent: 'demo', tracker: trackerRows },
			output: items
		}
	]);
});

test('openItems refuses non-array and non-JSON tracker output', async () => {
	const objectRun = vi.fn(async (_args: readonly string[]) => '{"items":[]}');
	const objectError = await failureOf(() =>
		new TrackerNoteAdapter({ agent: 'demo', run: objectRun }).openItems()
	);
	expect(objectError).toBeInstanceOf(QaSyncError);
	expect((objectError as Error).name).toBe('QaSyncError');
	expect((objectError as Error).message).toBe('Tracker returned unreadable output.');

	const textRun = vi.fn(async (_args: readonly string[]) => 'not json');
	const textError = await failureOf(() =>
		new TrackerNoteAdapter({ agent: 'demo', run: textRun }).openItems()
	);
	expect(textError).toBeInstanceOf(SyntaxError);
	expect(textError).not.toBeInstanceOf(QaSyncError);

	recordState('unreadable-output', [
		{
			name: 'object output is refused',
			input: '{"items":[]}',
			error: 'Tracker returned unreadable output.'
		},
		{ name: 'non-JSON output raises a syntax error', input: 'not json', error: 'SyntaxError' }
	]);
});

test('note runs tracker note for valid ids and text', async () => {
	const run = vi.fn(async (_args: readonly string[]) => '');
	const adapter = new TrackerNoteAdapter({ agent: 'demo', run });
	await expect(adapter.note('abc123', 'QA comment')).resolves.toBeUndefined();
	expect(run).toHaveBeenCalledTimes(1);
	expect(run).toHaveBeenCalledWith(['note', 'abc123', 'QA comment']);

	const twelveRun = vi.fn(async (_args: readonly string[]) => '');
	const twelveAdapter = new TrackerNoteAdapter({ agent: 'demo', run: twelveRun });
	await expect(twelveAdapter.note('abcdef123456', 'QA comment')).resolves.toBeUndefined();
	expect(twelveRun).toHaveBeenCalledWith(['note', 'abcdef123456', 'QA comment']);

	recordState('note-appended', [
		{
			name: 'six-character id appends the note',
			input: { id: 'abc123', text: 'QA comment' },
			output: { args: ['note', 'abc123', 'QA comment'] }
		},
		{
			name: 'twelve-character id appends the note',
			input: { id: 'abcdef123456', text: 'QA comment' },
			output: { args: ['note', 'abcdef123456', 'QA comment'] }
		}
	]);
});

test('note refuses item ids outside six to twelve lowercase letters or digits', async () => {
	const ids = ['--help', 'abcde', 'abcdef1234567', 'ABC123', ''];
	const run = vi.fn(async (_args: readonly string[]) => '');
	const adapter = new TrackerNoteAdapter({ agent: 'demo', run });
	const cases = [];
	for (const id of ids) {
		const error = await failureOf(() => adapter.note(id, 'x'));
		expect(error).toBeInstanceOf(QaSyncError);
		expect((error as Error).message).toBe('Invalid tracker item id.');
		cases.push({
			name: `refuses id "${id}"`,
			input: { id, text: 'x' },
			error: 'Invalid tracker item id.'
		});
	}
	expect(run).not.toHaveBeenCalled();
	recordState('invalid-id', cases);
});

test('note refuses empty and option-like text', async () => {
	const texts = ['', '--flag'];
	const run = vi.fn(async (_args: readonly string[]) => '');
	const adapter = new TrackerNoteAdapter({ agent: 'demo', run });
	const cases = [];
	for (const text of texts) {
		const error = await failureOf(() => adapter.note('abc123', text));
		expect(error).toBeInstanceOf(QaSyncError);
		expect((error as Error).message).toBe('Invalid tracker note.');
		cases.push({
			name: `refuses note "${text}"`,
			input: { id: 'abc123', text },
			error: 'Invalid tracker note.'
		});
	}
	expect(run).not.toHaveBeenCalled();
	recordState('invalid-note', cases);
});
