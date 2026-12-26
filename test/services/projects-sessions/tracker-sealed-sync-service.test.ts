import { rmSync } from 'node:fs';

import { join } from 'node:path';
import { createTempDirectory } from '../../support/temporary';

import { verifyTrackerSealedMigration } from '../../../src/services/projects-sessions/tracker-sealed-sync/verifyTrackerSealedMigration';

import { DatabaseSync } from 'node:sqlite';
import { TrackerSchemaAdapter } from '../../../src/adapters/projects-sessions/TrackerSchemaAdapter';
import { TrackerSealedJournal } from '../../../src/services/projects-sessions/tracker-sealed-sync/TrackerSealedJournal';
import { expect, test } from 'vitest';
import {
	SEALED_PREFERRED_PROVIDER_KIND,
	TrackerSealedSyncService
} from '../../../src/services/projects-sessions/tracker-sealed-sync/TrackerSealedSyncService';
import type { TrackerOperation } from '../../../src/repositories/projects-sessions/TrackerOperationRepository.types';
import {
	sealedScopeKeys,
	newScopeKeys
} from '../../../packages/remote/src/utils/networking-security/sealedScopeKeys';

const operation: TrackerOperation = {
	op_id: 'op-1',
	item_id: 'item-1',
	fields: { title: 'tracker canary' },
	hlc: '000000000000010-000000-test',
	node: 'test'
};

test('Tracker resumes a lost upload receipt and stops its cursor on an unauthenticated page', async ({
	onTestFinished
}) => {
	const keys = await sealedScopeKeys(newScopeKeys());
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	new TrackerSchemaAdapter(database).initialize();
	const journal = new TrackerSealedJournal(database, 'fixture-log');
	let envelope = '';
	let corrupt = true;
	const service = new TrackerSealedSyncService({
		origin: new URL('https://tracker.example'),
		deviceId: 'fixture-device',
		currentKeys: keys,
		keysAt: () => keys,
		store: journal,
		request: (async (url: URL, init: RequestInit) => {
			expect(url.pathname).toBe(
				'/api/sync/v1/ops/' + Buffer.from(keys.scopeId).toString('base64url')
			);
			if (init.method === 'POST') {
				const [posted] = JSON.parse(String(init.body)) as string[];
				expect(init.body).not.toContain(operation.item_id);
				if (!envelope) {
					envelope = posted;
					return new Response(null, { status: 503 });
				}
				expect(posted).toBe(envelope);
			}
			const bytes = Buffer.from(envelope, 'base64url');
			const opId = bytes.subarray(21, 53).toString('base64url');
			if (init.method === 'POST') return Response.json({ ops: [{ opId, seq: 1 }], head: 1 });
			if (corrupt) bytes[bytes.length - 1] ^= 1;
			return Response.json({
				ops: [{ seq: 1, opId, envelope: bytes.toString('base64url') }],
				next: 1,
				more: false
			});
		}) as typeof fetch
	});
	await service.stage(1, operation);
	await expect(service.push()).rejects.toThrow('503');
	await expect(service.push()).resolves.toBe(1);
	await expect(service.pull()).rejects.toThrow('authentication');
	expect(journal.cursor()).toBe(0);
	expect(database.prepare('SELECT title FROM items').all()).toEqual([]);
	corrupt = false;
	await expect(service.pull()).resolves.toBe(false);
	expect(journal.cursor()).toBe(1);
	expect(database.prepare('SELECT title FROM items').all()).toEqual([{ title: 'tracker canary' }]);
	await service.stage(1, operation);
	await expect(service.push()).resolves.toBe(0);
});

test('backup count and hash proof allows new sealed state and detects a changed legacy row', async ({
	onTestFinished
}) => {
	const directory = await createTempDirectory('tracker-sealed-proof-');
	onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	new TrackerSchemaAdapter(database).initialize();
	database.exec("INSERT INTO items (id, title) VALUES ('fixture', 'before')");
	const before = join(directory, 'before.sqlite');
	const after = join(directory, 'after.sqlite');
	const changed = join(directory, 'changed.sqlite');
	database.prepare('VACUUM INTO ?').run(before);
	new TrackerSealedJournal(database, 'fixture-log');
	database.prepare('VACUUM INTO ?').run(after);
	expect(verifyTrackerSealedMigration(before, after, { node: 'fixture' })).toMatchObject({
		matches: true,
		changedTables: []
	});
	database.exec("UPDATE items SET title = 'changed'");
	database.prepare('VACUUM INTO ?').run(changed);
	const proof = verifyTrackerSealedMigration(before, changed, { node: 'fixture' });
	expect(proof.matches).toBe(false);
	expect(proof.changedTables).toEqual(['items']);
	expect(proof.before.tables.find(({ name }) => name === 'items')?.rowCount).toBe(1);
	expect(proof.after.tables.find(({ name }) => name === 'items')?.rowCount).toBe(1);
});

test('Tracker preserves account-scope settings.preferredProvider records alongside item operations', async ({
	onTestFinished
}) => {
	const keys = await sealedScopeKeys(newScopeKeys());
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	new TrackerSchemaAdapter(database).initialize();
	const journal = new TrackerSealedJournal(database, 'account-log');
	const uploaded: { seq: number; opId: string; envelope: string }[] = [];
	const request = (async (_url: URL, init: RequestInit) => {
		if (init.method === 'POST') {
			const envelopes = JSON.parse(String(init.body)) as string[];
			expect(init.body).not.toContain(SEALED_PREFERRED_PROVIDER_KIND);
			expect(init.body).not.toContain('claude');
			const ops = envelopes.map((envelope) => {
				const opId = Buffer.from(envelope, 'base64url').subarray(21, 53).toString('base64url');
				const row = { seq: uploaded.length + 1, opId, envelope };
				uploaded.push(row);
				return { opId, seq: row.seq };
			});
			return Response.json({ ops, head: uploaded.length });
		}
		return Response.json({ ops: uploaded, next: uploaded.length, more: false });
	}) as typeof fetch;
	const service = new TrackerSealedSyncService({
		origin: new URL('https://tracker.example'),
		deviceId: 'mac-primary',
		currentKeys: keys,
		keysAt: () => keys,
		store: journal,
		request
	});
	const preferredProvider = {
		kind: SEALED_PREFERRED_PROVIDER_KIND,
		provider: 'claude',
		until: '2026-12-07T10:00:00Z',
		then: 'codex'
	};
	await service.stage(1, operation);
	await service.stageRecord(2, preferredProvider);
	await expect(service.push()).resolves.toBe(2);
	await expect(service.pull()).resolves.toBe(false);
	expect(journal.cursor()).toBe(2);
	expect(database.prepare('SELECT id, title FROM items').all()).toEqual([
		{ id: 'item-1', title: 'tracker canary' }
	]);
	expect(journal.latestRecord(SEALED_PREFERRED_PROVIDER_KIND)).toMatchObject({
		seq: 2,
		kind: SEALED_PREFERRED_PROVIDER_KIND,
		payload: preferredProvider
	});
});

test('Tracker surfaces the Hub sync storage limit message on 507 while keeping reads working', async ({
	onTestFinished
}) => {
	const keys = await sealedScopeKeys(newScopeKeys());
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	new TrackerSchemaAdapter(database).initialize();
	const journal = new TrackerSealedJournal(database, 'limit-log');
	const limitMessage =
		'Shared sync storage limit reached. Your data was not stored and no charge was made.';
	const service = new TrackerSealedSyncService({
		origin: new URL('https://tracker.example'),
		deviceId: 'guest-device',
		currentKeys: keys,
		keysAt: () => keys,
		store: journal,
		request: (async (_url: URL, init: RequestInit) => {
			if (init.method === 'POST') {
				return Response.json(
					{ error: 'storage-limit-reached', message: limitMessage },
					{ status: 507 }
				);
			}
			return Response.json({ ops: [], next: 0, more: false });
		}) as typeof fetch
	});
	await service.stage(1, operation);
	await expect(service.push()).rejects.toThrow(limitMessage);
	await expect(service.pull()).resolves.toBe(false);
});
