import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	formatHubMessageNote,
	hubMessageId,
	hubMessageItem,
	hubMessageLine,
	hubPaneMessage,
	hubSessionMessages,
	parseHubMessageNote
} from '../../src/utils/projects-sessions/hubSessionMessages';

const unitId = 'function.projects-sessions-hub-session-messages';
const symbol = 'hubSessionMessages';
const id = 'abcdefgh23-1a2b3c4d';
const other = 'zzzzzzzz23-00000000';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('A stored message becomes delivered, then acknowledged with its reply', () => {
	const notes = [
		{ at: 't1', text: `Hub message ${id} to run mac-a#7: please ship` },
		{ at: 't2', text: `Hub message ${id} delivered to sess-1 as att-9` },
		{ at: 't3', text: `Reply to Hub message ${id}: done` }
	];
	const output = hubSessionMessages(notes);

	expect(output).toEqual([
		{
			id,
			target: { kind: 'run', node: 'mac-a', runId: 7 },
			text: 'please ship',
			at: 't1',
			status: 'acknowledged',
			session: 'sess-1',
			deliveredAt: 't2',
			attempt: 'att-9',
			replies: [{ text: 'done', at: 't3' }]
		}
	]);
	record('folds-delivery-and-reply', [
		{ name: 'stored run message, delivery receipt, then reply', input: notes, output }
	]);
});

test('A waiting reason shows while stored and is removed on delivery', () => {
	const stored = [
		{ at: 't1', text: `Hub message ${id} to Chief of Staff: hi` },
		{ at: 't2', text: `Hub message ${id} waiting: pane busy` }
	];
	const waitingOutput = hubSessionMessages(stored);
	const delivered = [...stored, { at: 't3', text: `Hub message ${id} delivered to cos` }];
	const deliveredOutput = hubSessionMessages(delivered);

	expect(waitingOutput[0]).toEqual({
		id,
		target: { kind: 'cos' },
		text: 'hi',
		at: 't1',
		status: 'stored',
		reason: 'pane busy',
		replies: []
	});
	expect(deliveredOutput[0]).toMatchObject({
		status: 'delivered',
		session: 'cos',
		deliveredAt: 't3'
	});
	expect(deliveredOutput[0]).not.toHaveProperty('reason');
	expect(deliveredOutput[0]).not.toHaveProperty('attempt');
	record('waiting-reason-cleared-on-delivery', [
		{ name: 'waiting note while stored', input: stored, output: waitingOutput },
		{ name: 'delivery removes the waiting reason', input: delivered, output: deliveredOutput }
	]);
});

test('A refused message stays refused even after a reply or late delivery', () => {
	const notes = [
		{ at: 't1', text: `Hub message ${id} to Chief of Staff: hi` },
		{ at: 't2', text: `Hub message ${id} not delivered: run ended` },
		{ at: 't3', text: `Hub message ${id} delivered to s` },
		{ at: 't4', text: `Reply to Hub message ${id}: late` }
	];
	const output = hubSessionMessages(notes);

	expect(output[0]).toEqual({
		id,
		target: { kind: 'cos' },
		text: 'hi',
		at: 't1',
		status: 'refused',
		reason: 'run ended',
		replies: [{ text: 'late', at: 't4' }]
	});
	expect(output[0]).not.toHaveProperty('session');
	record('refused-is-final', [
		{ name: 'refusal, late delivery, then reply', input: notes, output }
	]);
});

test('Other notes, events without a message and repeated message notes are ignored', () => {
	const notes = [
		{ at: 't0', text: 'just a note' },
		{ at: 't1', text: `Reply to Hub message ${other}: orphan` },
		{ at: 't2', text: `Hub message ${id} to Chief of Staff: first` },
		{ at: 't3', text: `Hub message ${id} to Chief of Staff: second` }
	];
	const output = hubSessionMessages(notes);
	const empty = hubSessionMessages([]);

	expect(output).toHaveLength(1);
	expect(output[0]).toMatchObject({ text: 'first', at: 't2' });
	expect(empty).toEqual([]);
	record('ignores-unknown-and-duplicates', [
		{ name: 'unrelated, orphan, and repeated notes', input: notes, output },
		{ name: 'no notes', input: [], output: empty }
	]);
});

test('The note formatters strip control characters and round-trip through the parser', () => {
	const line = hubMessageLine('  a\n\tb c   d ');
	const note = formatHubMessageNote(id, { kind: 'cos' }, 'x\ny');
	const parsed = parseHubMessageNote(note);
	const unrelated = parseHubMessageNote('hello');

	expect(line).toBe('a b c d');
	expect(note).toBe(`Hub message ${id} to Chief of Staff: x y`);
	expect(parsed).toEqual({ type: 'message', id, target: { kind: 'cos' }, text: 'x y' });
	expect(unrelated).toBeNull();
	record('formatters-are-one-line', [
		{ name: 'control characters become single spaces', input: '  a\n\tb c   d ', output: line },
		{ name: 'formatted note round-trips', input: note, output: parsed },
		{ name: 'unrelated note is not a message', input: 'hello', output: unrelated }
	]);
});

test('Message ids come from the item and uuid, and pane text says how to reply', () => {
	const built = hubMessageId('abcdefgh23', '1A2B3C4D-0000-4000-8000-000000000001');
	const short = hubMessageId('short', '1a2b3c4d');
	const item = hubMessageItem(id);
	const noItem = hubMessageItem('abc-1a2b3c4d');
	const pane = hubPaneMessage(id, '/clear\nnow');

	expect(built).toBe(id);
	expect(short).toBeNull();
	expect(item).toBe('abcdefgh23');
	expect(noItem).toBeNull();
	expect(pane).toBe(
		`Message from Daniel via Hub (${id}): /clear now -- Reply to Daniel in the Hub with: tracker reply ${id} "<your reply>"`
	);
	record('ids-and-pane-text', [
		{
			name: 'id from item and uuid',
			input: ['abcdefgh23', '1A2B3C4D-0000-4000-8000-000000000001'],
			output: built
		},
		{ name: 'short item is rejected', input: ['short', '1a2b3c4d'], output: short },
		{ name: 'item from message id', input: id, output: item },
		{ name: 'malformed message id has no item', input: 'abc-1a2b3c4d', output: noItem },
		{
			name: 'pane text is one line with reply instructions',
			input: [id, '/clear\nnow'],
			output: pane
		}
	]);
});
