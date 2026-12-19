import { createServer } from 'node:http';
import { trackerUpstreamLink } from '../../../src/services/projects-sessions/tracker-node-service/trackerUpstreamLink';
import { TrackerNodeTransportError } from '../../../src/services/projects-sessions/tracker-node-service/TrackerNodeTransportError';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerSpokeLoopService } from '../../../src/services/projects-sessions/TrackerSpokeLoopService';
import type { TrackerSpokeLoopOptions } from '../../../src/services/projects-sessions/TrackerSpokeLoopService.types';
import type { TrackerSpokeOperation } from '../../../src/services/projects-sessions/TrackerSpokeSyncService.types';

test('flushes a committed write, retries its lost receipt and cancels the outstanding pull on stop', async () => {
	const db = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(db, 'fixture-spoke');
	const abort = new AbortController();
	const errors = vi.fn();
	const fixture = spokeTransport();
	const loop = new TrackerSpokeLoopService({
		store,
		secret: 'synthetic-spoke-loop-key',
		pushIntervalMs: 10,
		onError: errors,
		transport: fixture.transport
	});
	const running = loop.run(abort.signal);
	try {
		await expect(loop.run(abort.signal)).rejects.toThrow(/already running/);
		const op = store.appendLocal({ itemId: 'fixture-item', fields: { title: 'Fixture commit' } });
		await vi.waitFor(() => expect(errors).toHaveBeenCalledTimes(1));
		expect(loop.status()).toMatchObject({
			connected: false,
			pending_push: 1,
			lastError: 'push failed'
		});
		fixture.allowReceipt.resolve();
		await vi.waitFor(() => expect(store.getMeta('pushed_seq')).toBe('1'), {
			interval: 5,
			timeout: 500
		});
		expect(fixture.operations).toEqual(new Set([op.op_id]));
		expect(fixture.state.pushAttempts).toBe(2);
		expect(errors).toHaveBeenCalledTimes(1);
		fixture.allowPull.resolve();
		await vi.waitFor(() =>
			expect(loop.status()).toMatchObject({
				connected: true,
				pending_push: 0,
				lastError: null,
				lastPullOk: expect.any(String),
				lastPushOk: expect.any(String)
			})
		);
	} finally {
		abort.abort();
		fixture.allowReceipt.resolve();
		fixture.allowPull.resolve();
		await running;
		db.close();
	}
	expect(fixture.state.pullAborted).toBe(true);
});

function spokeTransport() {
	const operations = new Set<string>();
	const allowReceipt = Promise.withResolvers<void>();
	const allowPull = Promise.withResolvers<void>();
	const state = { pushAttempts: 0, pullAborted: false };
	let pullAttempts = 0;
	const transport: TrackerSpokeLoopOptions['transport'] = async (request, signal) => {
		if (request.method === 'GET') {
			// The first push establishes hub identity and invalidates the concurrent pull.
			if (++pullAttempts <= 2) {
				await allowPull.promise;
				return { hub: 'fixture-hub', db_id: 'fixture-hub', ops: [], max: 0, last: 0 };
			}
			await once(signal, 'abort');
			state.pullAborted = true;
			throw signal.reason;
		}
		const body = JSON.parse(request.body ?? '') as { ops: TrackerSpokeOperation[] };
		for (const op of body.ops) operations.add(op.op_id);
		if (++state.pushAttempts === 1) throw new Error('fixture dropped receipt');
		await allowReceipt.promise;
		return { ok: true, db_id: 'fixture-hub' };
	};
	return { transport, state, operations, allowReceipt, allowPull };
}

test.each([503, 401, 504])(
	'primary rechecks transient pull %i once before fencing launch jobs',
	async (status) => {
		const db = new DatabaseSync(':memory:');
		const store = new TrackerPersistenceService(db, 'daniel-primary-mbp');
		store.writeMeta({ hub_db_id: 'fixture-hub' });
		const stop = new AbortController();
		const errors = vi.fn();
		const paths: string[] = [];
		const page = { hub: 'fixture-hub', db_id: 'fixture-hub', ops: [], max: 0, last: 0 };
		const loop = new TrackerSpokeLoopService({
			store,
			secret: 'synthetic-spoke-loop-key',
			nodeScoped: true,
			link: 'hub',
			onError: errors,
			async transport(req, signal) {
				paths.push(req.pathAndQuery);
				if (paths.length === 1) return page;
				if (paths.length === 2 || status !== 503)
					throw new TrackerNodeTransportError('fixture', status);
				if (paths.length === 3) return page;
				await once(signal, 'abort');
				throw signal.reason;
			}
		});
		const running = loop.run(stop.signal);
		try {
			await vi.waitFor(() => expect(errors.mock.calls.length || paths.length >= 4).toBeTruthy());
			expect(paths.slice(0, 3)).toEqual(
				Array.from(
					{ length: status === 401 ? 2 : 3 },
					(_, i) => '/sync/pull?since=0&wait=' + (i === 2 ? 0 : 25)
				)
			);
			expect(loop.status().connected).toBe(status === 503);
			expect(errors).toHaveBeenCalledTimes(status === 503 ? 0 : 1);
		} finally {
			stop.abort();
			await running;
			db.close();
		}
	}
);

test('primary retries the identical journal batch once after a lost receipt', async () => {
	const db = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(db, 'daniel-primary-mbp');
	const stop = new AbortController();
	const batches: string[] = [];
	const loop = new TrackerSpokeLoopService({
		store,
		secret: 'synthetic-spoke-loop-key',
		nodeScoped: true,
		link: 'hub',
		async transport(req, signal) {
			if (req.method === 'POST') {
				batches.push(req.body!);
				if (batches.length === 1) throw new DOMException('lost receipt', 'TimeoutError');
				expect(req.timeoutMs).toBe(2000);
				return { ok: true, db_id: 'fixture-hub' };
			}
			if (!store.getMeta('hub_db_id'))
				return { hub: 'fixture-hub', db_id: 'fixture-hub', ops: [], max: 0, last: 0 };
			await once(signal, 'abort');
			throw signal.reason;
		}
	});
	const running = loop.run(stop.signal);
	try {
		await vi.waitFor(() => expect(loop.status().connected).toBe(true));
		store.appendLocal({ itemId: 'fixture-item', fields: { title: 'fixture' } });
		await vi.waitFor(() => expect(loop.status().pending_push).toBe(0));
		expect(batches).toHaveLength(2);
		expect(batches[1]).toBe(batches[0]);
		expect(loop.status().lastError).toBeNull();
	} finally {
		stop.abort();
		await running;
		db.close();
	}
});

test('a renewal wake replaces a blocked HTTP poll with one immediate signed read', async () => {
	const db = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(db, 'daniel-primary-mbp');
	const stop = new AbortController();
	const paths: string[] = [];
	const server = createServer((request, response) => {
		paths.push(request.url!);
		if (paths.length === 1 || paths.length === 3)
			response.end(
				JSON.stringify({ hub: 'fixture-hub', db_id: 'fixture-hub', ops: [], max: 0, last: 0 })
			);
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const address = server.address();
	if (!address || typeof address === 'string') throw new Error('fixture failed to bind');
	const link = trackerUpstreamLink(
		{ url: 'http://127.0.0.1:' + address.port, nodeScoped: true },
		'synthetic-spoke-loop-key',
		'hub',
		false
	);
	const errors = vi.fn();
	const loop = new TrackerSpokeLoopService({ ...link, store, onError: errors });
	const running = loop.run(stop.signal);
	try {
		await vi.waitFor(() => expect(paths).toHaveLength(2));
		link.interruptPull?.();
		await vi.waitFor(() => expect(paths).toHaveLength(4));
		expect(paths[2]).toBe('/sync/pull?since=0&wait=0');
		expect(loop.status().connected).toBe(true);
		expect(errors).not.toHaveBeenCalled();
	} finally {
		stop.abort();
		server.closeAllConnections();
		server.close();
		await running;
		db.close();
	}
});
