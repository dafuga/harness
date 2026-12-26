import { expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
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
import { moveTo, showPreviews } from '../scripts/shared-checks/TestFactory/warmPool';
import { ensureHubConfig, uiTreeHash } from '../scripts/shared-checks/checkUnitBuild';
import type { LocalChannelState } from '../scripts/shared-checks/checkUnitPoolState.types';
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
	const hub = join(dir, 'packages/hub');
	const socket = join(hub, '.cache/unit-pool.sock');
	const registry = join(dir, 'active.json');
	let stopped = false;
	const server = makeTestPoolServer(socket, () => {
		stopped = true;
	});
	try {
		mkdirSync(join(hub, '.svelte-kit'), { recursive: true });
		writeFileSync(join(hub, '.svelte-kit/tsconfig.json'), '{}');
		await ensureHubConfig(dir);
		expect(existsSync(dirname(socket))).toBe(true);
		await new Promise<void>((resolve, reject) => {
			server.once('error', reject);
			server.listen(socket, resolve);
		});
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

function gitFixture() {
	const root = mkdtempSync(join(tmpdir(), 'warm-pool-git-'));
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
	git('init', '-q');
	const commit = (file: string, text: string) => {
		mkdirSync(dirname(join(root, file)), { recursive: true });
		writeFileSync(join(root, file), text);
		git('add', '.');
		git('-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '-qm', 'fix: ' + file);
		return git('rev-parse', 'HEAD');
	};
	const state = (pin: string, liveDev: boolean) =>
		({ pin, tree: git('rev-parse', pin + '^{tree}'), uiTree: '', liveDev }) as LocalChannelState;
	return { root, git, commit, state, end: () => rmSync(root, { recursive: true, force: true }) };
}
const row = 'packages/reports/src/components/Row.svelte';

test('a live pool moves to a commit with only component changes and restarts for any other', async () => {
	const { root, git, commit, state, end } = gitFixture();
	try {
		const first = commit(row, 'one');
		const live = state(first, true);
		let restarts = 0;
		const move = (to: LocalChannelState, pin: string) =>
			moveTo(root, to, { pin, trial: false, needPreview: false }, () => void restarts++);
		const edited = commit(row, 'two');
		expect(await move(state(first, false), edited)).toBe(false);
		expect(restarts).toBe(0);
		expect(await move(live, edited)).toBe(true);
		expect(restarts).toBe(1);
		expect(live).toMatchObject({ pin: edited, tree: git('rev-parse', 'HEAD^{tree}') });
		const code = commit('packages/hub/src/lib/route.ts', 'export {}');
		expect(await move(live, code)).toBe(false);
		expect(live.pin).toBe(edited);
		writeFileSync(join(root, row), 'not committed');
		expect(await move(live, code)).toBe(false);
	} finally {
		end();
	}
});

test('previews hold the parts asked for, and never pass for all of them', async () => {
	const { root, commit, end } = gitFixture();
	try {
		commit('.gitignore', '.cache');
		commit(row, 'one');
		const cache = join(root, 'packages/hub/.cache');
		mkdirSync(join(cache, 'unit-preview'), { recursive: true });
		writeFileSync(join(cache, 'unit-preview/preview.js'), '');
		const built: unknown[] = [];
		const build = {
			all: async () => void built.push('all'),
			parts: async (_root: string, names: readonly string[]) => void built.push(names)
		};
		const show = (parts?: string[]) => showPreviews(root, parts, build);
		await show(['Row']);
		await show(['Row']);
		await show(['Card']);
		expect(built).toEqual([['Row'], ['Card', 'Row']]);
		expect(readFileSync(join(cache, 'unit-preview-build'), 'utf8')).not.toBe(uiTreeHash(root));
		await show();
		commit(row, 'two');
		await show(['Row']);
		expect(built.slice(2)).toEqual(['all', ['Row']]);
	} finally {
		end();
	}
});
