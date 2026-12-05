import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { hubSessionMessages } from '../../src/utils/projects-sessions/hubSessionMessages';

const recorded = {
	unitId: 'function.projects-sessions-hub-session-messages',
	symbol: 'hubSessionMessages',
	evidence: 'examples-cases'
} as const;

test('Folds a delivered and answered Chief of Staff message', () => {
	const notes = [
		{
			at: '2026-11-29T10:00:00Z',
			text: 'Hub message abcdefghij-0123abcd to Chief of Staff: Hello'
		},
		{
			at: '2026-11-29T10:01:00Z',
			text: 'Hub message abcdefghij-0123abcd delivered to cos-pane as att-1'
		},
		{ at: '2026-11-29T10:02:00Z', text: 'Reply to Hub message abcdefghij-0123abcd: On it' }
	];
	const messages = hubSessionMessages(notes);
	expect(messages).toEqual([
		{
			id: 'abcdefghij-0123abcd',
			target: { kind: 'cos' },
			text: 'Hello',
			at: '2026-11-29T10:00:00Z',
			status: 'acknowledged',
			session: 'cos-pane',
			deliveredAt: '2026-11-29T10:01:00Z',
			attempt: 'att-1',
			replies: [{ text: 'On it', at: '2026-11-29T10:02:00Z' }]
		}
	]);
	recordExampleCases(
		{
			...recorded,
			state: 'folds-a-delivered-and-answered-chief-of-staff-message',
			file: 'folds-a-delivered-and-answered-chief-of-staff-message.json'
		},
		[{ name: 'delivered and answered message', input: { notes }, output: messages }]
	);
});

test('Keeps a refused run message refused after a reply', () => {
	const notes = [
		{ at: '2026-11-29T10:00:00Z', text: 'Hub message abcdefghij-0123abcd to run mb2#42: Deploy?' },
		{
			at: '2026-11-29T10:01:00Z',
			text: 'Hub message abcdefghij-0123abcd not delivered: run ended'
		},
		{ at: '2026-11-29T10:02:00Z', text: 'Reply to Hub message abcdefghij-0123abcd: ok' }
	];
	const messages = hubSessionMessages(notes);
	expect(messages).toHaveLength(1);
	expect(messages[0]).toMatchObject({
		target: { kind: 'run', node: 'mb2', runId: 42 },
		text: 'Deploy?',
		status: 'refused',
		reason: 'run ended',
		replies: [{ text: 'ok', at: '2026-11-29T10:02:00Z' }]
	});
	recordExampleCases(
		{
			...recorded,
			state: 'keeps-a-refused-run-message-refused-after-a-reply',
			file: 'keeps-a-refused-run-message-refused-after-a-reply.json'
		},
		[{ name: 'refused run message receives reply', input: { notes }, output: messages }]
	);
});

test('Records a waiting reason then clears it on delivery', () => {
	const message = {
		at: '2026-11-29T10:00:00Z',
		text: 'Hub message abcdefghij-0123abcd to Chief of Staff: Hello'
	};
	const waiting = {
		at: '2026-11-29T10:01:00Z',
		text: 'Hub message abcdefghij-0123abcd waiting: pane busy'
	};
	const waitingNotes = [message, waiting];
	const stored = hubSessionMessages(waitingNotes);
	expect(stored[0]).toMatchObject({ status: 'stored', reason: 'pane busy' });
	const deliveredNotes = [
		...waitingNotes,
		{ at: '2026-11-29T10:02:00Z', text: 'Hub message abcdefghij-0123abcd delivered to s1' }
	];
	const delivered = hubSessionMessages(deliveredNotes);
	expect(delivered[0]).toMatchObject({ status: 'delivered', session: 's1' });
	expect(delivered[0]).not.toHaveProperty('reason');
	expect(delivered[0]).not.toHaveProperty('attempt');
	recordExampleCases(
		{
			...recorded,
			state: 'records-a-waiting-reason-then-clears-it-on-delivery',
			file: 'records-a-waiting-reason-then-clears-it-on-delivery.json'
		},
		[
			{ name: 'waiting message', input: { notes: waitingNotes }, output: stored },
			{ name: 'waiting message delivered', input: { notes: deliveredNotes }, output: delivered }
		]
	);
});

test('Ignores unrelated notes and receipts for unknown messages', () => {
	const notes = [
		{ at: '2026-11-29T10:00:00Z', text: 'Started work' },
		{ at: '2026-11-29T10:01:00Z', text: 'Hub message abcdefghij-0123abcd delivered to s1' }
	];
	const messages = hubSessionMessages(notes);
	expect(messages).toEqual([]);
	recordExampleCases(
		{
			...recorded,
			state: 'ignores-unrelated-notes-and-receipts-for-unknown-messages',
			file: 'ignores-unrelated-notes-and-receipts-for-unknown-messages.json'
		},
		[{ name: 'unrelated note and orphan receipt', input: { notes }, output: messages }]
	);
});
