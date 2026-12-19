import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../src/repositories/projects-sessions/TrackerWatchRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerWatchService } from '../../../src/services/projects-sessions/TrackerWatchService';

it('tracker watch CLI and Local API parses add, list, remove, and test-event CLI requests', () => {
	const add = nativeTrackerArgs([
		'watch',
		'add',
		'xbzn1r',
		'--channel',
		'gmail',
		'--account',
		'daniel@example.com',
		'--thread',
		'1a248b8112a2e0c4',
		'--unblock',
		'--once'
	]);
	expect(add.request).toEqual({
		method: 'POST',
		path: '/watches',
		body: {
			itemId: 'xbzn1r',
			channel: 'gmail',
			account: 'daniel@example.com',
			criteria: { threadId: '1a248b8112a2e0c4' },
			unblockOnReply: true,
			oneShot: true
		}
	});

	const list = nativeTrackerArgs(['watch', 'list', 'xbzn1r']);
	expect(list.request).toEqual({ method: 'GET', path: '/watches?item=xbzn1r' });

	const accounts = nativeTrackerArgs(['watch', 'accounts', '--channel', 'gmail']);
	expect(accounts.request).toEqual({ method: 'GET', path: '/watches/accounts?channel=gmail' });

	const remove = nativeTrackerArgs(['watch', 'remove', 'w_123']);
	expect(remove.request).toEqual({ method: 'DELETE', path: '/watches/w_123' });

	const dir = mkdtempSync(join(tmpdir(), 'watch-fixture-'));
	try {
		const file = join(dir, 'event.json');
		writeFileSync(
			file,
			JSON.stringify({
				externalEventId: 'ev-1',
				channel: 'gmail',
				threadId: '1a248b8112a2e0c4',
				sender: 'support@anthropic.com',
				body: 'Reply arrived',
				receivedAt: 1700000000000
			})
		);
		const testEvent = nativeTrackerArgs(['watch', 'test-event', 'w_123', '--fixture', file]);
		expect(testEvent.request.method).toBe('POST');
		expect(testEvent.request.path).toBe('/watches/w_123/test-event');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

it('tracker watch CLI and Local API handles /watches routes end-to-end in TrackerLocalApiService', async () => {
	const db = new DatabaseSync(':memory:');
	const now = () => Date.UTC(2026, 11, 6, 12, 0, 0);
	const store = new TrackerPersistenceService(db, 'daniel-primary-mbp', { now });
	const items = new TrackerItemReadRepository(db);
	const repo = new TrackerWatchRepository(db);
	repo.initialize();
	const watches = new TrackerWatchService(store, items, repo, { now });
	const api = new TrackerLocalApiService(store, items, { now, watches });

	store.appendLocal({
		itemId: 'xbzn1r0000',
		fields: { title: 'Wait on Anthropic', status: 'blocked', blocked_reason: 'waiting' }
	});

	const createdRes = await api.handle(
		new Request('http://127.0.0.1/watches', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				itemId: 'xbzn1r',
				channel: 'gmail',
				criteria: { threadId: '1a248b8112a2e0c4' }
			})
		})
	);
	expect(createdRes.status).toBe(201);
	const created = (await createdRes.json()) as { id: string; itemId: string; state: string };
	expect(created.itemId).toBe('xbzn1r0000');
	expect(created.state).toBe('active');

	const listRes = await api.handle(new Request('http://127.0.0.1/watches?item=xbzn1r'));
	expect(listRes.status).toBe(200);
	expect(((await listRes.json()) as unknown[]).length).toBe(1);

	const eventRes = await api.handle(
		new Request(`http://127.0.0.1/watches/${created.id}/test-event`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				externalEventId: 'msg-99',
				channel: 'gmail',
				threadId: '1a248b8112a2e0c4',
				sender: 'support@anthropic.com',
				body: 'Approved, no secrets here.',
				receivedAt: Date.UTC(2026, 11, 6, 12, 15, 0)
			})
		})
	);
	expect(eventRes.status).toBe(200);
	const ev = (await eventRes.json()) as { matched: boolean; unblocked: boolean };
	expect(ev.matched).toBe(true);
	expect(ev.unblocked).toBe(true);

	const removeRes = await api.handle(
		new Request(`http://127.0.0.1/watches/${created.id}`, { method: 'DELETE' })
	);
	expect(removeRes.status).toBe(200);
});

it('tracker watch Local API returns configured read-only watch accounts', async () => {
	const db = new DatabaseSync(':memory:');
	const now = () => Date.UTC(2026, 11, 6, 12, 0, 0);
	const store = new TrackerPersistenceService(db, 'daniel-primary-mbp', { now });
	const items = new TrackerItemReadRepository(db);
	const repo = new TrackerWatchRepository(db);
	repo.initialize();
	const watches = new TrackerWatchService(store, items, repo, {
		now,
		accounts: [
			{ channel: 'gmail', account: 'daniel@example.com', label: 'personal' },
			{ channel: 'gmail', account: 'daniel@greymass.com', label: 'greymass' }
		]
	});
	const api = new TrackerLocalApiService(store, items, { now, watches });

	const res = await api.handle(new Request('http://127.0.0.1/watches/accounts?channel=gmail'));
	expect(res.status).toBe(200);
	expect(await res.json()).toEqual([
		{ channel: 'gmail', account: 'daniel@example.com', label: 'personal' },
		{ channel: 'gmail', account: 'daniel@greymass.com', label: 'greymass' }
	]);
});
