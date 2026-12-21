import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { checkGit } from './checkGit';
import { buildPreview, uiTreeHash } from './checkUnitBuild';
import {
	readActivePoolRecord,
	readSocketStatus,
	registerActivePool,
	sendPoolControl,
	shutdownPoolSocket,
	unregisterActivePool
} from './checkUnitPoolRegistry';
import type { LocalChannelState, PoolStatusPayload } from './checkUnitPoolState.types';

export {
	readActivePoolRecord,
	readSocketStatus,
	registerActivePool,
	sendPoolControl,
	shutdownPoolSocket,
	unregisterActivePool
};

export function poolIdleTimeoutMs(env: Record<string, string | undefined> = process.env): number {
	const parsed = Number(env.HARNESS_UNIT_POOL_IDLE_MS);
	if (Number.isFinite(parsed) && parsed >= 1000) return parsed;
	return 20 * 60 * 1000;
}

export function createPoolState(root: string, trial: boolean, liveDev: boolean) {
	const pin = checkGit(root, ['rev-parse', 'HEAD']).trim();
	const tree = checkGit(root, ['rev-parse', pin + '^{tree}']).trim();
	let lastActivityAt = Date.now();
	let stopFn: () => void = () => {};
	const state: LocalChannelState = {
		pin,
		tree,
		uiTree: uiTreeHash(root, pin),
		liveDev,
		touch: () => {
			lastActivityAt = Date.now();
		},
		repin: async (nextPin: string, needPreview: boolean, expectedTree?: string) => {
			const headNow = checkGit(root, ['rev-parse', 'HEAD']).trim();
			const treeNow = checkGit(root, ['rev-parse', 'HEAD^{tree}']).trim();
			const sameHead = headNow === nextPin;
			const sameTree = Boolean(expectedTree && treeNow === expectedTree);
			if (!sameHead && !sameTree) return false;
			if (!trial && checkGit(root, ['status', '--porcelain'])) return false;
			const nextUiTree = sameTree ? state.uiTree : uiTreeHash(root, nextPin);
			if (!liveDev && nextUiTree !== state.uiTree) return false;
			if (liveDev && needPreview && nextUiTree !== state.uiTree) await buildPreview(root);
			state.pin = nextPin;
			state.tree = treeNow;
			state.uiTree = nextUiTree;
			return true;
		},
		shutdown: () => stopFn()
	};
	return {
		state,
		idleMs: () => Date.now() - lastActivityAt,
		onStop: (fn: () => void) => {
			stopFn = fn;
		}
	};
}

async function tryReuseActiveSocket(
	activeSocket: string,
	head: string,
	opts: { trial: boolean; dev: boolean; needPreview: boolean; tree?: string }
): Promise<boolean> {
	const active = await readSocketStatus(activeSocket);
	if (!active || active.trial !== opts.trial || (opts.dev && !active.liveDev)) return false;
	if (active.pin === head && active.ready > 0) return true;
	if (!opts.tree || active.tree !== opts.tree) return false;
	const repin = await sendPoolControl(activeSocket, '/repin', {
		pin: head,
		tree: opts.tree,
		needPreview: opts.needPreview
	}).catch(() => null);
	return repin?.status === 200;
}

export async function tryReuseLocalPool(
	socket: string,
	head: string,
	opts: { trial: boolean; dev: boolean; needPreview: boolean; tree?: string }
): Promise<boolean> {
	const activeSocket = readActivePoolRecord()?.socket;
	if (!existsSync(socket) && activeSocket && activeSocket !== socket && existsSync(activeSocket)) {
		if (await tryReuseActiveSocket(activeSocket, head, opts)) return true;
	}
	if (!existsSync(socket)) return false;
	const local = await readSocketStatus(socket);
	if (!local) {
		await shutdownPoolSocket(socket);
		return false;
	}
	if (local.trial === opts.trial && (!opts.dev || Boolean(local.liveDev))) {
		if (local.pin === head && local.ready > 0) return true;
		const repin = await sendPoolControl(socket, '/repin', {
			pin: head,
			tree: opts.tree,
			needPreview: opts.needPreview
		}).catch(() => null);
		if (repin?.status === 200) return true;
	}
	await shutdownPoolSocket(socket);
	if (existsSync(socket)) throw Error('Local pool has a different revision or trial mode');
	return false;
}

export async function spawnDetachedPool(
	root: string,
	head: string,
	opts: { trial: boolean; dev: boolean },
	probe: () => Promise<PoolStatusPayload | null | undefined>
): Promise<(() => Promise<void>) | undefined> {
	const args = ['bun', 'src/cli/index.ts', 'test', 'units', '--serve'];
	if (opts.trial) args.push('--trial');
	if (opts.dev) args.push('--dev');
	const ephemeral = process.env.HARNESS_UNIT_POOL_EPHEMERAL === '1';
	const child = Bun.spawn(args, {
		cwd: root,
		stdin: 'ignore',
		stdout: 'ignore',
		stderr: ephemeral ? 'inherit' : 'ignore',
		detached: !ephemeral
	});
	if (!ephemeral) child.unref();
	try {
		await waitForPoolReady(probe, head, opts.trial, child);
	} catch (error) {
		child.kill('SIGTERM');
		throw error;
	}
	if (!ephemeral) return undefined;
	return async () => {
		child.kill('SIGTERM');
		await child.exited;
	};
}

export async function waitForPoolReady(
	probe: () => Promise<PoolStatusPayload | null | undefined>,
	head: string,
	trial: boolean,
	child: { exitCode: number | null }
): Promise<void> {
	const deadline = Date.now() + 240000;
	while (Date.now() < deadline && child.exitCode === null) {
		await delay(150);
		const pool = await probe();
		if (pool?.pin === head && pool.trial === trial && pool.ready && pool.unitReady) return;
	}
	throw Error('Unit pool did not become ready for ' + head);
}
