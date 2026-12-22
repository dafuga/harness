import { expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { localChannel } from '../scripts/shared-checks/checkUnitBrokerLocal';
import {
	createPoolState,
	poolIdleTimeoutMs,
	readSocketStatus,
	registerActivePool,
	sendPoolControl,
	shutdownPoolSocket,
	tryReuseLocalPool,
	unregisterActivePool
} from '../scripts/shared-checks/checkUnitPoolState';
import { createCandidateQueue } from '../scripts/shared-checks/checkUnitCandidate';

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

test('poolIdleTimeoutMs respects valid overrides and defaults to 20 minutes', () => {
	expect(poolIdleTimeoutMs({})).toBe(20 * 60 * 1000);
	expect(poolIdleTimeoutMs({ HARNESS_UNIT_POOL_IDLE_MS: '5000' })).toBe(5000);
	expect(poolIdleTimeoutMs({ HARNESS_UNIT_POOL_IDLE_MS: 'bad' })).toBe(20 * 60 * 1000);
});

test('a live pool moves to a commit with only component changes and restarts for any other', async () => {
	const root = mkdtempSync(join(tmpdir(), 'warm-pool-git-'));
	const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
	const commit = (file: string, text: string) => {
		mkdirSync(dirname(join(root, file)), { recursive: true });
		writeFileSync(join(root, file), text);
		git('add', '.');
		git('-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '-qm', 'fix: ' + file);
		return git('rev-parse', 'HEAD').trim();
	};
	const row = 'packages/reports/src/components/Row.svelte';
	try {
		git('init', '-q');
		commit(row, 'one');
		const calls: string[] = [];
		const update = {
			preview: async () => void calls.push('preview'),
			freshThread: () => void calls.push('thread')
		};
		const live = createPoolState(root, false, true, update).state;
		const built = createPoolState(root, false, false, update).state;
		const edited = commit(row, 'two');
		expect(await built.repin(edited, true)).toBe(false);
		expect(calls).toEqual([]);
		expect(await live.repin(edited, true)).toBe(true);
		expect(calls).toEqual(['preview', 'thread']);
		expect(live).toMatchObject({ pin: edited, tree: git('rev-parse', 'HEAD^{tree}').trim() });
		const code = commit('packages/hub/src/lib/route.ts', 'export {}');
		expect(await live.repin(code, true)).toBe(false);
		expect(live.pin).toBe(edited);
		expect(calls).toHaveLength(2);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
