import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test, vi, onTestFinished } from 'vitest';
import * as host from '../../../src/adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import { TrackerWatchRepository } from '../../../src/repositories/projects-sessions/TrackerWatchRepository';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerHostEffectsSchema } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostEffectsSchema';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { fixturePolicy, primary } from '../../support/trackerDispatcherFixture';

const watchId = 'w_0123456789',
	itemId = 'reply00001',
	threadId = 'acbd1234',
	peer = 'peer@example.org';
const signal = new AbortController().signal;
const pin = { enabled: true as const, watchId, threadId, peer };
function message(id: string, from = peer, label = 'INBOX') {
	return {
		id,
		threadId,
		labelIds: [label],
		internalDate: '1764000000000',
		payload: { headers: [{ name: 'From', value: from }] }
	};
}

function fixture() {
	const dir = mkdtempSync(join(tmpdir(), 'gmail-mock-'));
	let db = new DatabaseSync(join(dir, 'test.db'));
	onTestFinished(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		db.close();
		rmSync(dir, { recursive: true, force: true });
	});
	let clock = Date.parse('2026-12-14T11:00:00Z');
	const now = () => clock;
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: { key, id: run.item_id, state: 'live', startedAt: now() }
	}));
	const gmailWatch = { ...pin, leaseFile: join(dir, 'lease') };
	const open = (enabled = true, held = false) =>
		new TrackerNativeRuntimeService(db, {
			node: primary,
			role: 'hub',
			now,
			hostEffectsHeld: held,
			hostEffects: enabled ? { gmailWatch } : undefined,
			dispatch: { policy: fixturePolicy(now), runner: { start, observe: async () => undefined } }
		});
	const token = vi
		.spyOn(host, 'runTrackerHostCommand')
		.mockResolvedValue({ stdout: 'MOCK', stderr: '', code: 0 });
	vi.spyOn(host, 'controlledTrackerExecutable').mockImplementation((path) => path);
	const messages = [message('old')];
	const http = vi.fn(async () => Response.json({ messages }));
	vi.stubGlobal('fetch', http);
	const runtime = open();
	seed(runtime, db, clock);
	return {
		runtime,
		open,
		start,
		token,
		http,
		messages,
		advance: () => {
			clock += 60000;
		},
		restart() {
			db.close();
			db = new DatabaseSync(join(dir, 'test.db'));
			return open();
		},
		item: () => new TrackerItemReadRepository(db, now).get(itemId),
		repo: () => new TrackerWatchRepository(db)
	};
}

test('MOCK Gmail requires explicit host opt-in, a dispatcher and a matching active watch', async () => {
	const f = fixture();
	expect(f.open(false).gmailWorker).toBeUndefined();
	expect(f.open(true, true).gmailWorker).toBeUndefined();
	const active = { mode: 'active', checkpoint: 'test', gmailWatch: pin };
	expect(trackerHostEffectsSchema.safeParse(active).success).toBe(true);
	expect(
		trackerHostEffectsSchema.safeParse({
			...active,
			gmailWatch: { ...pin, threadId: '../messages' }
		}).success
	).toBe(false);
	f.repo().cancel(watchId, Date.now());
	await f.runtime.gmailWorker!(signal);
	expect(f.token).not.toHaveBeenCalled();
	expect(f.http).not.toHaveBeenCalled();
});

test('MOCK Gmail baselines history, ignores sent, draft and non-peer, and schedules one start across replay and restart', async () => {
	const f = fixture();
	await f.runtime.gmailWorker!(signal);
	expect(f.token).toHaveBeenCalledWith(
		'/Users/danielfugere/.local/libexec/tracker-gmail-readonly',
		[],
		expect.any(AbortSignal),
		{ maxBuffer: 8192 }
	);
	expect(f.item().auto).toBeFalsy();
	f.messages.push(
		message('own', peer, 'SENT'),
		message('draft', peer, 'DRAFT'),
		message('fake', 'other' + peer),
		message('new')
	);
	f.advance();
	await f.runtime.gmailWorker!(signal);
	expect(
		f
			.repo()
			.events(watchId)
			.map((e) => e.externalEventId)
	).toEqual(['new']);
	expect(f.item().status).toBe('open');
	expect(f.item().auto).toBeTruthy();
	const runtime = f.restart();
	await runtime.gmailWorker!(signal);
	await runtime.scheduler!.tick(signal);
	await runtime.gmailWorker!(signal);
	await runtime.scheduler!.tick(signal);
	expect(f.start).toHaveBeenCalledTimes(1);
	expect(f.repo().events(watchId)).toHaveLength(1);
	expect(JSON.stringify(f.item().notes_log)).not.toContain(peer);
});

test('MOCK Gmail retains a second simultaneous reply until the first request clears', async () => {
	const f = fixture();
	await f.runtime.gmailWorker!(signal);
	f.messages.push(message('first'), message('second'));
	await f.runtime.gmailWorker!(signal);
	const first = f.item().auto;
	expect(first).toBeTruthy();
	const runtime = f.restart();
	await runtime.gmailWorker!(signal);
	expect(f.item().auto).toBe(first);
	runtime.store.appendLocal({ itemId, fields: { auto: null } });
	await runtime.gmailWorker!(signal);
	expect(f.item().auto).toBeTruthy();
	expect(f.item().auto).not.toBe(first);
	expect(f.repo().events(watchId)).toHaveLength(2);
});

test('MOCK Gmail latches an outage across SQLite reopen and rearms only on successful thread read', async () => {
	const f = fixture();
	const fail = () => f.http.mockResolvedValueOnce(new Response(null, { status: 503 }));
	const alerts = () =>
		f.item().notes_log.filter((n) => n.text.includes('Gmail reply checks failed'));
	fail();
	await f.runtime.gmailWorker!(signal);
	expect(f.runtime.store.getMeta('watchdog_alerts')).toContain('gmail-watch');
	const runtime = f.restart();
	f.advance();
	fail();
	await runtime.gmailWorker!(signal);
	expect(alerts()).toHaveLength(1);
	f.advance();
	await runtime.gmailWorker!(signal);
	f.advance();
	fail();
	await runtime.gmailWorker!(signal);
	expect(alerts()).toHaveLength(2);
});

function seed(runtime: TrackerNativeRuntimeService, db: DatabaseSync, clock: number) {
	runtime.store.appendLocal({
		itemId,
		fields: {
			title: 'Wait for reply',
			kind: 'task',
			status: 'blocked',
			project: 'harness',
			computer: primary,
			created_by: primary
		}
	});
	new TrackerWatchRepository(db).create({
		id: watchId,
		itemId,
		channel: 'gmail',
		account: 'danielfugere28@gmail.com',
		criteria: { sender: peer, threadId },
		oneShot: false,
		unblockOnReply: true,
		createdAt: clock
	});
}

test('MOCK Gmail rolls back the receipt and unblock when queue persistence fails', async () => {
	const f = fixture();
	await f.runtime.gmailWorker!(signal);
	f.messages.push(message('retry'));
	vi.spyOn(f.runtime.store, 'writeMeta').mockImplementationOnce(() => {
		throw new Error('mock disk full');
	});
	await expect(f.runtime.gmailWorker!(signal)).rejects.toThrow('mock disk full');
	expect(f.repo().events(watchId)).toEqual([]);
	expect(f.item().status).toBe('blocked');
	await f.runtime.gmailWorker!(signal);
	expect(f.repo().events(watchId)).toHaveLength(1);
	expect(f.item().auto).toBeTruthy();
});
