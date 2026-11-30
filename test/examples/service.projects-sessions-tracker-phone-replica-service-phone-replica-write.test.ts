import { DatabaseSync } from 'node:sqlite';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { PhoneReplicaWriteService } from '../../src/services/projects-sessions/tracker-phone-replica-service/PhoneReplicaWriteService';
import {
	attentionRevision,
	readPhoneReplicaItem
} from '../../src/services/projects-sessions/tracker-phone-replica-service/phoneReplicaRows';
import {
	isPhoneReplicaAction,
	needsOpenFlag,
	phoneReplicaActions,
	statusGuarded
} from '../../src/services/projects-sessions/tracker-phone-replica-service/phoneReplicaActions';

const unitId = 'service.projects-sessions-tracker-phone-replica-service-phone-replica-write';
const symbol = 'PhoneReplicaWriteService';
const now = Date.parse('2026-11-21T10:00:00Z');
const scope = 'a'.repeat(64);
const intentId = '11111111-1111-4111-8111-111111111111';

type Cases = Parameters<typeof recordExampleCases>[1];

function record(state: string, cases: Cases): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function fixture(token = 't'.repeat(32)) {
	const store = new TrackerPersistenceService(new DatabaseSync(':memory:'), 'hub-node', {
		now: () => now
	});
	store.appendLocal({ itemId: 'item1', fields: { title: 'Task one', status: 'open' } });
	const grant = { device: 'phone-1', token };
	const service = new PhoneReplicaWriteService(store, () => now, grant);
	return { store, service };
}

const base = { version: 1, intentId, itemId: 'item1', action: 'note', text: 'hello' };

function noteIntent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return { ...base, ...overrides };
}

function push(service: PhoneReplicaWriteService, scopeId: string, fields: Record<string, unknown>) {
	return service.push(scopeId, fields as never);
}

function rejectionOf(run: () => unknown): { status: number; message: string } {
	try {
		run();
	} catch (error) {
		const failure = error as Error & { status: number };
		return { status: failure.status, message: failure.message };
	}
	throw new Error('expected the write to be rejected');
}

function headersWith(overrides: Record<string, string | null> = {}): Headers {
	const fields = {
		authorization: 'Bearer ' + 't'.repeat(32),
		'x-tracker-phone-device': 'phone-1',
		'x-tracker-phone-scope': scope,
		...overrides
	};
	return new Headers(Object.entries(fields).filter(([, value]) => value !== null));
}

test('Returns the scope only for the right device, bearer token and hex scope', () => {
	const { service } = fixture();
	const cases: Cases = [
		{ name: 'matching device, token and scope', input: 'phone-1 + bearer', output: scope },
		{ name: 'wrong bearer token', input: 'Bearer wrong', output: null },
		{ name: 'other phone device', input: 'phone-2', output: null },
		{ name: 'scope is not hex', input: 'xyz', output: null },
		{ name: 'scope header missing', input: 'no scope', output: null },
		{ name: 'token shorter than 32 characters', input: 'short grant', output: null }
	];
	expect(service.scope(headersWith())).toBe(scope);
	expect(service.scope(headersWith({ authorization: 'Bearer wrong' }))).toBeNull();
	expect(service.scope(headersWith({ 'x-tracker-phone-device': 'phone-2' }))).toBeNull();
	expect(service.scope(headersWith({ 'x-tracker-phone-scope': 'xyz' }))).toBeNull();
	expect(service.scope(headersWith({ 'x-tracker-phone-scope': null }))).toBeNull();
	expect(fixture('short').service.scope(headersWith())).toBeNull();
	record('scope-requires-device-token-and-scope', cases);
});

test('Accepts a note intent and appends one journal operation', () => {
	const { store, service } = fixture();
	const listener = vi.fn();
	store.subscribe(listener);
	const before = store.maxSeq();

	const receipt = push(service, scope, noteIntent());

	expect(receipt).toEqual({ intentId, status: 'accepted' });
	expect(store.maxSeq()).toBe(before + 1);
	expect(store.opsSince(before, 10)[0]).toMatchObject({
		item_id: 'item1',
		actor: 'Harness Studio'
	});
	const notes = JSON.stringify(
		store.database.prepare('SELECT text FROM item_notes WHERE item_id = ?').all('item1')
	);
	expect(notes).toContain('hello');
	expect(listener).toHaveBeenCalledTimes(1);
	record('push-note-commits-and-records-actor', [
		{ name: 'note intent is accepted and journaled', input: noteIntent(), output: receipt }
	]);
});

test('Accepts an exact replay without writing and flags a changed body for the same intent id', () => {
	const { store, service } = fixture();
	expect(push(service, scope, noteIntent())).toEqual({ intentId, status: 'accepted' });
	const seq = store.maxSeq();

	const replay = push(service, scope, noteIntent());
	const changed = push(service, scope, noteIntent({ text: 'different' }));
	const otherScope = push(service, 'b'.repeat(64), noteIntent());

	expect(replay).toEqual({ intentId, status: 'accepted' });
	expect(changed).toEqual({ intentId, status: 'conflict', reason: 'intent' });
	expect(otherScope).toEqual({ intentId, status: 'accepted' });
	expect(store.maxSeq()).toBe(seq + 1);
	record('replay-is-idempotent-and-changed-body-conflicts', [
		{ name: 'exact replay is accepted without a write', input: noteIntent(), output: replay },
		{
			name: 'changed body on the same intent conflicts',
			input: noteIntent({ text: 'different' }),
			output: changed
		},
		{ name: 'same intent under another scope is fresh', input: 'scope b', output: otherScope }
	]);
});

test('Reports item, attention and status conflicts without writing', () => {
	const { store, service } = fixture();
	const seq = store.maxSeq();
	const start = { ...noteIntent(), action: 'start', text: '', expectedStatus: 'open' };
	const itemMissing = push(service, scope, noteIntent({ itemId: 'nope' }));
	const staleRevision = push(service, scope, { ...start, revision: 'f'.repeat(64) });
	const revision = attentionRevision(readPhoneReplicaItem(store.database, 'item1', now)!);
	const staleStatus = push(service, scope, { ...start, revision, expectedStatus: 'done' });

	expect(itemMissing).toEqual({ intentId, status: 'conflict', reason: 'item' });
	expect(staleRevision).toMatchObject({ status: 'conflict', reason: 'attention' });
	expect(staleStatus).toMatchObject({ status: 'conflict', reason: 'attention' });
	expect(store.maxSeq()).toBe(seq);
	record('conflicts-for-missing-item-stale-attention-and-status', [
		{ name: 'unknown item id conflicts', input: 'nope', output: itemMissing },
		{ name: 'stale attention revision conflicts', input: 'f'.repeat(8), output: staleRevision },
		{ name: 'stale expected status conflicts', input: 'done vs open', output: staleStatus }
	]);
});

const envelope = 'invalid phone write version or fields';
const malformed: Array<[string, Record<string, unknown>, string]> = [
	['version 2', noteIntent({ version: 2 }), envelope],
	['unknown field', noteIntent({ extra: 1 }), envelope],
	['bad item id', noteIntent({ itemId: 'Bad Id' }), 'invalid phone item id'],
	['bad intent id', noteIntent({ intentId: 'nope' }), 'invalid phone intent id'],
	['unknown action', noteIntent({ action: 'explode' }), 'invalid phone action'],
	['empty note text', noteIntent({ text: '' }), 'invalid phone write text'],
	['oversized text', noteIntent({ text: 'x'.repeat(513) }), 'invalid phone write text'],
	[
		'note with revision',
		noteIntent({ revision: 'f'.repeat(64) }),
		'invalid phone attention revision'
	],
	[
		'start without expected status',
		noteIntent({ action: 'start', text: '', revision: 'f'.repeat(64) }),
		'invalid phone expected status'
	],
	['option on a note', noteIntent({ option: 2 }), 'invalid phone option']
];

test('Throws status-400 errors for malformed intents', () => {
	const { store, service } = fixture();
	const seq = store.maxSeq();
	for (const [, fields, message] of malformed) {
		expect(rejectionOf(() => push(service, scope, fields))).toEqual({ status: 400, message });
	}
	expect(store.maxSeq()).toBe(seq);
	record(
		'push-validates-the-envelope',
		malformed.map(([name, input, message]) => ({ name, input, error: { status: 400, message } }))
	);
});

test('Exposes the action field table and status guards', () => {
	expect(phoneReplicaActions.note).toEqual({ field: 'text', required: true });
	expect(phoneReplicaActions.answer).toEqual({ field: 'answer', required: true });
	expect(phoneReplicaActions.start).toEqual({ field: 'note', required: false });
	expect(phoneReplicaActions.remind).toEqual({ field: 'at', required: true });
	expect(phoneReplicaActions.resolve).toEqual({ field: 'answer', required: false });
	expect([...needsOpenFlag].sort()).toEqual(['answer', 'resolve']);
	for (const action of ['start', 'done', 'remind', 'ignore'])
		expect(statusGuarded.has(action as never)).toBe(true);
	for (const action of ['note', 'flag', 'answer'])
		expect(statusGuarded.has(action as never)).toBe(false);
	expect(isPhoneReplicaAction('note')).toBe(true);
	expect(isPhoneReplicaAction('toString')).toBe(false);
	expect(isPhoneReplicaAction('bogus')).toBe(false);
	expect(isPhoneReplicaAction(5)).toBe(false);
	record('action-table-guards-and-type-check', [
		{ name: 'note field table entry', input: 'note', output: phoneReplicaActions.note },
		{ name: 'start field table entry', input: 'start', output: phoneReplicaActions.start },
		{ name: 'toString is not an action', input: 'toString', output: false },
		{ name: 'number is not an action', input: 5, output: false }
	]);
});
