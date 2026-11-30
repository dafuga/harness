import { DatabaseSync } from 'node:sqlite';
import { test, onTestFinished, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerOutgoingDraftService } from '../../src/services/projects-sessions/TrackerOutgoingDraftService';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';

const unitId = 'service.projects-sessions-tracker-outgoing-draft';

function record(state: string, file: string, cases: Parameters<typeof recordExampleCases>[1]) {
	return recordExampleCases(
		{ unitId, symbol: 'TrackerOutgoingDraftService', state, evidence: 'examples-cases', file },
		cases
	);
}

const submitted = {
	id: '77ecc6dd-7d69-4c9c-9981-2804ecc6f93c',
	itemId: 'item123456',
	message: {
		channel: 'gmail',
		account: 'fixture',
		to: ['receiver@example.test'],
		cc: [],
		body: 'Original body'
	}
};
const creator = { kind: 'agent' as const, by: 'fixture-host' };
const owner = { kind: 'owner' as const, by: 'Daniel' };
const displayed = { id: submitted.id, revision: 1 };

function fixture() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const store = new TrackerPersistenceService(database, 'hub');
	store.appendLocal({ itemId: submitted.itemId, fields: { title: 'Fixture' } });
	const send = vi.fn(async () => ({ kind: 'sent' as const, receipt: { reference: 'delivery-1' } }));
	const service = new TrackerOutgoingDraftService(store, {
		provider: (message) => (message.account === 'fixture' ? send : undefined)
	});
	const items = new TrackerItemReadRepository(database);
	return {
		service,
		send,
		notes: () => items.getStored(submitted.itemId).notes_log.map(({ text }) => text)
	};
}

test('create-is-idempotent-and-agent-scoped', () => {
	const { service } = fixture();
	const draft = service.create(submitted, creator);
	expect(service.create(submitted, creator)).toEqual(draft);
	expect(service.list(owner)).toEqual([draft]);
	expect(service.list({ kind: 'agent', by: 'other' })).toEqual([]);
	expect(draft).toMatchObject({ id: submitted.id, itemId: 'item123456', by: 'fixture-host' });
	record('create-is-idempotent-and-agent-scoped', 'create.json', [
		{ name: 'identical create returns the same draft', input: submitted, output: draft },
		{ name: 'owner lists the draft', input: owner, output: [draft] },
		{ name: 'other agent lists nothing', input: { kind: 'agent', by: 'other' }, output: [] }
	]);
});

test('create-rejects-invalid-conflicting-and-orphan-drafts', () => {
	const { service } = fixture();
	expect(() => service.create({ ...submitted, by: 'Daniel' }, creator)).toThrow('invalid draft');
	service.create(submitted, creator);
	const conflicting = { ...submitted, message: { ...submitted.message, body: 'Other body' } };
	expect(() => service.create(conflicting, creator)).toThrow('draft id already in use');
	const orphan = { ...submitted, id: '4ee88a6a-bb36-4dfc-b48c-e256e52ec359', itemId: 'zzzzzzzzzz' };
	expect(() => service.create(orphan, creator)).toThrow('draft task not found');
	const fresh = fixture().service;
	const badRecipient = { ...submitted, message: { ...submitted.message, to: ['not-an-email'] } };
	expect(() => fresh.create(badRecipient, creator)).toThrow('invalid email recipient');
	record('create-rejects-invalid-conflicting-and-orphan-drafts', 'create-rejects.json', [
		{
			name: 'extra field is invalid',
			input: { ...submitted, by: 'Daniel' },
			error: 'invalid draft'
		},
		{
			name: 'reused id with other content',
			input: conflicting,
			error: 'draft id already in use'
		},
		{ name: 'unknown task is an orphan', input: orphan, error: 'draft task not found' },
		{ name: 'bad recipient is rejected', input: badRecipient, error: 'invalid email recipient' }
	]);
});

test('agent-cannot-edit-discard-or-send', async () => {
	const { service, send } = fixture();
	service.create(submitted, creator);
	const edit = { to: ['a@example.test'], cc: [], body: 'x' };
	expect(() => service.edit(displayed, edit, creator)).toThrow('owner approval required');
	expect(() => service.discard(displayed, creator)).toThrow('owner approval required');
	await expect(service.send(displayed, creator)).rejects.toThrow('owner approval required');
	expect(send).not.toHaveBeenCalled();
	record('agent-cannot-edit-discard-or-send', 'agent-denied.json', [
		{
			name: 'agent edit is denied',
			input: { displayed, edit },
			error: 'owner approval required'
		},
		{ name: 'agent discard is denied', input: displayed, error: 'owner approval required' },
		{ name: 'agent send is denied', input: displayed, error: 'owner approval required' }
	]);
});

test('owner-edit-then-send-delivers-once-and-notes-without-body', async () => {
	const { service, send, notes } = fixture();
	service.create(submitted, creator);
	service.edit(displayed, { to: ['new@example.test'], cc: [], body: 'Reviewed body' }, owner);
	await expect(service.send(displayed, owner)).rejects.toThrow('draft changed');
	const revision = { ...displayed, revision: 2 };
	const results = await Promise.allSettled([
		service.send(revision, owner),
		service.send(revision, owner)
	]);
	expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
	expect(send).toHaveBeenCalledTimes(1);
	expect(send.mock.calls[0]).toEqual([
		expect.objectContaining({ body: 'Reviewed body', to: ['new@example.test'] }),
		expect.any(String)
	]);
	expect(service.list(owner)).toMatchObject([
		{ status: 'sent', receipt: { reference: 'delivery-1' } }
	]);
	expect(notes()).toContain(`Outgoing draft ${submitted.id} edited (revision 2)`);
	expect(notes()).toContain(`Outgoing draft ${submitted.id} approved (revision 2)`);
	expect(notes()).toContain(`Outgoing draft ${submitted.id} sent (revision 2, receipt delivery-1)`);
	expect(notes().join('\n')).not.toContain('Reviewed body');
	expect(notes().join('\n')).not.toContain('new@example.test');
	record('owner-edit-then-send-delivers-once-and-notes-without-body', 'owner-send.json', [
		{ name: 'stale revision 1 is refused', input: displayed, error: 'draft changed' },
		{ name: 'first send of revision 2 delivers', input: revision, output: 'sent' },
		{ name: 'concurrent second send is refused', input: revision, error: 'draft changed' }
	]);
});

test('unconfirmed-delivery-is-not-retried', async () => {
	const { service, send } = fixture();
	service.create(submitted, creator);
	send.mockRejectedValueOnce(new Error('provider response was lost'));
	await expect(service.send(displayed, owner)).resolves.toMatchObject({ delivery: 'unconfirmed' });
	await expect(service.send(displayed, owner)).rejects.toThrow('draft changed');
	expect(send).toHaveBeenCalledTimes(1);
	record('unconfirmed-delivery-is-not-retried', 'unconfirmed.json', [
		{ name: 'lost response leaves draft unconfirmed', input: displayed, output: 'unconfirmed' },
		{ name: 'retry after unconfirmed is refused', input: displayed, error: 'draft changed' }
	]);
});

test('review-queue-marks-send-ability-by-account', async () => {
	const { service } = fixture();
	service.create(submitted, creator);
	const unavailable = {
		...submitted,
		id: '4ee88a6a-bb36-4dfc-b48c-e256e52ec359',
		message: { ...submitted.message, account: 'unavailable' }
	};
	service.create(unavailable, creator);
	const queue = service.reviewQueue();
	const entryA = queue.find(({ id }) => id === submitted.id);
	const entryB = queue.find(({ id }) => id === unavailable.id);
	expect(entryA).toMatchObject({ canSend: true, delivery: 'idle' });
	expect(entryB).toMatchObject({ canSend: false });
	await expect(service.send({ id: unavailable.id, revision: 1 }, owner)).rejects.toThrow(
		'sending account unavailable'
	);
	expect(service.discard({ id: unavailable.id, revision: 1 }, owner).status).toBe('discarded');
	record('review-queue-marks-send-ability-by-account', 'queue.json', [
		{ name: 'bound account draft can send', input: submitted.id, output: { canSend: true } },
		{
			name: 'unbound account draft cannot send',
			input: unavailable.id,
			output: { canSend: false }
		}
	]);
});
