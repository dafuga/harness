import { expect, test } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { localChannel } from '../scripts/shared-checks/checkUnitBrokerLocal';
import {
	poolIdleTimeoutMs,
	readSocketStatus,
	registerActivePool,
	sendPoolControl,
	shutdownPoolSocket,
	tryReuseLocalPool,
	unregisterActivePool
} from '../scripts/shared-checks/checkUnitPoolState';
import { createCandidateQueue } from '../scripts/shared-checks/checkUnitCandidate';
import { hasGreenTreeUnit, recordTreePassed } from '../scripts/shared-checks/checkUnitHistory';

function makeTestPoolServer(socket: string, onStop: () => void) {
	let pin = 'a'.repeat(40);
	let tree = 'c'.repeat(40);
	const server = localChannel(
		{
			contracts: 0,
			waiting: new Map(),
			queue: [],
			candidates: createCandidateQueue(),
			ready: new Set([0]),
			wake: new Set(),
			capacity: () => 2
		},
		{
			slots: 2,
			trial: false,
			ids: new Set(),
			shots: new Set(['page-PlansPage-default-desktop']),
			vitest: {
				ready: () => true,
				pid: 123,
				run: async () => [],
				close: (() => undefined) as never
			},
			state: {
				get pin() {
					return pin;
				},
				set pin(v: string) {
					pin = v;
				},
				get tree() {
					return tree;
				},
				set tree(v: string) {
					tree = v;
				},
				uiTree: 'tree-1',
				liveDev: true,
				touch: () => {},
				repin: async (nextPin: string, _needPreview: boolean, expectedTree?: string) => {
					pin = nextPin;
					if (expectedTree) tree = expectedTree;
					return true;
				},
				shutdown: () => {
					onStop();
					server.close();
					rmSync(socket, { force: true });
				}
			}
		}
	);
	return server;
}

test('warm pool local channel supports /repin, /shutdown, and reuse without restart', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'warm-pool-'));
	const socket = join(dir, 'pool.sock');
	const registry = join(dir, 'active.json');
	let stopped = false;
	const server = makeTestPoolServer(socket, () => {
		stopped = true;
	});
	await new Promise<void>((resolve) => server.listen(socket, resolve));
	try {
		await registerActivePool(
			{ pid: process.pid, socket, root: dir, liveDev: true, trial: false },
			registry
		);
		expect(await readSocketStatus(socket)).toMatchObject({
			pin: 'a'.repeat(40),
			tree: 'c'.repeat(40),
			liveDev: true,
			ready: 1,
			busy: 0
		});
		const nextHead = 'b'.repeat(40);
		expect(
			await tryReuseLocalPool(socket, nextHead, {
				trial: false,
				dev: true,
				needPreview: false,
				tree: 'c'.repeat(40)
			})
		).toBe(true);
		expect((await readSocketStatus(socket))?.pin).toBe(nextHead);
		expect((await sendPoolControl(socket, '/status')).status).toBe(200);
		await shutdownPoolSocket(socket, 3000);
		expect(stopped).toBe(true);
		expect(existsSync(socket)).toBe(false);
		unregisterActivePool(socket, registry);
	} finally {
		server.close();
		rmSync(dir, { recursive: true, force: true });
	}
});

test('same-tree green unit cache records passing shots and skips failures or other trees', () => {
	const home = mkdtempSync(join(tmpdir(), 'tree-cache-'));
	const treeA = '1'.repeat(40);
	const treeB = '2'.repeat(40);
	try {
		recordTreePassed(home, treeA, [
			{ id: 'page-PlansPage-default-desktop', elapsedMs: 120, designPassed: true, match: 95.1 },
			{
				id: 'page-PlansPage-unavailable-phone',
				elapsedMs: 120,
				designPassed: false,
				match: 88.2,
				error: 'Prototype target not reached'
			},
			{ id: 'vitest:packages/reports/test/components/plans-page.test.ts', elapsedMs: 45 }
		]);
		expect(hasGreenTreeUnit(home, treeA, 'page-PlansPage-default-desktop', true)).toBe(true);
		expect(hasGreenTreeUnit(home, treeA, 'page-PlansPage-unavailable-phone', true)).toBe(false);
		expect(
			hasGreenTreeUnit(
				home,
				treeA,
				'vitest:packages/reports/test/components/plans-page.test.ts',
				false
			)
		).toBe(true);
		expect(hasGreenTreeUnit(home, treeB, 'page-PlansPage-default-desktop', true)).toBe(false);
	} finally {
		rmSync(home, { recursive: true, force: true });
	}
});

test('poolIdleTimeoutMs respects valid overrides and defaults to 20 minutes', () => {
	expect(poolIdleTimeoutMs({})).toBe(20 * 60 * 1000);
	expect(poolIdleTimeoutMs({ HARNESS_UNIT_POOL_IDLE_MS: '5000' })).toBe(5000);
	expect(poolIdleTimeoutMs({ HARNESS_UNIT_POOL_IDLE_MS: 'bad' })).toBe(20 * 60 * 1000);
});
