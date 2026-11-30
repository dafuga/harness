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

const id = 'abcdefgh23-1a2b3c4d';
const other = 'zzzzzzzz23-00000000';
const unit = 'function.projects-sessions-hub-session-messages';
const symbol = 'hubSessionMessages';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId: unit, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('folds delivery and reply', () => {
	const notes = [
		{ at: 't1', text: `Hub message ${id} to run mac-a#7: please ship` },
		{ at: 't2', text: `Hub message ${id} delivered to sess-1 as att-9` },
		{ at: 't3', text: `Reply to Hub message ${id}: done` }
	];
	const result = hubSessionMessages(notes);
	const expected = [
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
	];
	expect(result).toEqual(expected);
	record('folds-delivery-and-reply', [
		{ name: 'notes fold into one acknowledged message', input: notes, output: expected }
	]);
});

test('waiting reason clears on delivery', () => {
	const stored = [
		{ at: 't1', text: `Hub message ${id} to Chief of Staff: hi` },
		{ at: 't2', text: `Hub message ${id} waiting: pane busy` }
	];
	const waiting = hubSessionMessages(stored)[0];
	const expectedWaiting = {
		id,
		target: { kind: 'cos' },
		text: 'hi',
		at: 't1',
		status: 'stored',
		reason: 'pane busy',
		replies: []
	};
	expect(waiting).toEqual(expectedWaiting);
	const withDelivery = [...stored, { at: 't3', text: `Hub message ${id} delivered to cos` }];
	const delivered = hubSessionMessages(withDelivery)[0];
	expect(delivered.status).toBe('delivered');
	expect(delivered.session).toBe('cos');
	expect(delivered.deliveredAt).toBe('t3');
	expect(Object.hasOwn(delivered, 'reason')).toBe(false);
	expect(Object.hasOwn(delivered, 'attempt')).toBe(false);
	record('waiting-reason-cleared-on-delivery', [
		{ name: 'stored message shows its waiting reason', input: stored, output: expectedWaiting },
		{
			name: 'delivery clears the reason and sets the session',
			input: withDelivery,
			output: delivered
		}
	]);
});

test('refused is final', () => {
	const notes = [
		{ at: 't1', text: `Hub message ${id} to Chief of Staff: hi` },
		{ at: 't2', text: `Hub message ${id} not delivered: run ended` },
		{ at: 't3', text: `Hub message ${id} delivered to s` },
		{ at: 't4', text: `Reply to Hub message ${id}: late` }
	];
	const result = hubSessionMessages(notes)[0];
	const expected = {
		id,
		target: { kind: 'cos' },
		text: 'hi',
		at: 't1',
		status: 'refused',
		reason: 'run ended',
		replies: [{ text: 'late', at: 't4' }]
	};
	expect(result).toEqual(expected);
	expect(Object.hasOwn(result, 'session')).toBe(false);
	record('refused-is-final', [
		{ name: 'refusal survives later delivery and a reply', input: notes, output: expected }
	]);
});

test('ignores unknown notes and duplicate messages', () => {
	const notes = [
		{ at: 't0', text: 'just a note' },
		{ at: 't1', text: `Reply to Hub message ${other}: orphan` },
		{ at: 't2', text: `Hub message ${id} to Chief of Staff: first` },
		{ at: 't3', text: `Hub message ${id} to Chief of Staff: second` }
	];
	const result = hubSessionMessages(notes);
	expect(result).toHaveLength(1);
	expect(result[0].text).toBe('first');
	expect(result[0].at).toBe('t2');
	expect(hubSessionMessages([])).toEqual([]);
	record('ignores-unknown-and-duplicates', [
		{ name: 'orphan reply and repeated message are dropped', input: notes, output: result },
		{ name: 'no notes gives no messages', input: [], output: [] }
	]);
});

test('formatters are one line and round-trip through the parser', () => {
	const line = hubMessageLine('  a\n\tb c   d ');
	expect(line).toBe('a b c d');
	const note = formatHubMessageNote(id, { kind: 'cos' }, 'x\ny');
	expect(note).toBe(`Hub message ${id} to Chief of Staff: x y`);
	const parsed = parseHubMessageNote(note);
	expect(parsed).toEqual({ type: 'message', id, target: { kind: 'cos' }, text: 'x y' });
	expect(parseHubMessageNote('hello')).toBeNull();
	record('formatters-are-one-line', [
		{ name: 'control characters become single spaces', input: '  a\n\tb c   d ', output: line },
		{ name: 'formatted note parses back', input: note, output: parsed },
		{ name: 'plain text is not a message note', input: 'hello', output: null }
	]);
});

test('message ids and pane text', () => {
	const messageId = hubMessageId('abcdefgh23', '1A2B3C4D-0000-4000-8000-000000000001');
	expect(messageId).toBe(id);
	expect(hubMessageId('short', '1a2b3c4d')).toBeNull();
	expect(hubMessageItem(id)).toBe('abcdefgh23');
	expect(hubMessageItem('abc-1a2b3c4d')).toBeNull();
	const pane = hubPaneMessage(id, '/clear\nnow');
	expect(pane).toBe(
		`Message from Daniel via Hub (${id}): /clear now -- Reply to Daniel in the Hub with: tracker reply ${id} "<your reply>"`
	);
	record('ids-and-pane-text', [
		{ name: 'id joins item and uuid tail', input: 'abcdefgh23', output: messageId },
		{ name: 'short item is rejected', input: 'short', output: null },
		{ name: 'pane text tells how to reply', input: '/clear\nnow', output: pane }
	]);
});
