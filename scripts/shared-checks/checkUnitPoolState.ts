import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkGit } from './checkGit';
import { buildPreview, uiTreeHash } from './checkUnitBuild';
import type {
	ActiveWarmPoolRecord,
	LocalChannelState,
	PoolStatusPayload
} from './checkUnitPoolState.types';

const activePoolFile = () =>
	join(homedir(), '.local/state/harness/test-units/active-warm-pool.json');

export function sendPoolControl(
	socket: string,
	path: string,
	payload?: Record<string, unknown>
): Promise<{ status: number; body: string }> {
	return new Promise((resolve, reject) => {
		const data = payload ? JSON.stringify(payload) : undefined;
		const req = request(
			{
				socketPath: socket,
				path,
				method: data ? 'POST' : 'GET',
				headers: data ? { 'content-type': 'application/json' } : undefined
			},
			(res) => {
				let body = '';
				res.setEncoding('utf8');
				res.on('data', (chunk) => {
					body += chunk;
				});
				res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
			}
		);
		req.setTimeout(30000, () => req.destroy(Error('Pool control timeout')));
		req.on('error', reject);
		req.end(data);
	});
}

export async function readSocketStatus(socket: string): Promise<PoolStatusPayload | null> {
	if (!existsSync(socket)) return null;
	try {
		const res = await sendPoolControl(socket, '/status');
		return res.status === 200 ? (JSON.parse(res.body) as PoolStatusPayload) : null;
	} catch {
		return null;
	}
}

export async function shutdownPoolSocket(socket: string, timeoutMs = 15000): Promise<void> {
	if (!existsSync(socket)) return;
	if (!(await readSocketStatus(socket))) {
		try {
			unlinkSync(socket);
		} catch {
			/* Socket already removed. */
		}
		return;
	}
	await sendPoolControl(socket, '/shutdown', {}).catch(() => undefined);
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline && existsSync(socket)) await delay(150);
}

export function readActivePoolRecord(path = activePoolFile()): ActiveWarmPoolRecord | null {
	if (!existsSync(path)) return null;
	try {
		return JSON.parse(readFileSync(path, 'utf8')) as ActiveWarmPoolRecord;
	} catch {
		return null;
	}
}

export async function registerActivePool(
	record: ActiveWarmPoolRecord,
	path = activePoolFile()
): Promise<void> {
	const previous = readActivePoolRecord(path);
	if (previous && previous.socket !== record.socket && existsSync(previous.socket)) {
		const status = await readSocketStatus(previous.socket);
		if (!status || status.busy === 0) await shutdownPoolSocket(previous.socket, 8000);
	}
	mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
	writeFileSync(path, JSON.stringify(record), { mode: 0o600 });
}

export function unregisterActivePool(socket: string, path = activePoolFile()): void {
	const current = readActivePoolRecord(path);
	if (current?.socket !== socket) return;
	try {
		unlinkSync(path);
	} catch {
		/* Already removed. */
	}
}

export function poolIdleTimeoutMs(env: Record<string, string | undefined> = process.env): number {
	const parsed = Number(env.HARNESS_UNIT_POOL_IDLE_MS);
	if (Number.isFinite(parsed) && parsed >= 1000) return parsed;
	return 20 * 60 * 1000;
}

export function createPoolState(root: string, trial: boolean, liveDev: boolean) {
	const pin = checkGit(root, ['rev-parse', 'HEAD']).trim();
	let lastActivityAt = Date.now();
	let stopFn: () => void = () => {};
	const state: LocalChannelState = {
		pin,
		uiTree: uiTreeHash(root, pin),
		liveDev,
		touch: () => {
			lastActivityAt = Date.now();
		},
		repin: async (nextPin: string, needPreview: boolean) => {
			if (checkGit(root, ['rev-parse', 'HEAD']).trim() !== nextPin) return false;
			if (!trial && checkGit(root, ['status', '--porcelain'])) return false;
			const nextTree = uiTreeHash(root, nextPin);
			if (!liveDev && nextTree !== state.uiTree) return false;
			if (liveDev && needPreview && nextTree !== state.uiTree) await buildPreview(root);
			state.pin = nextPin;
			state.uiTree = nextTree;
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

export async function tryReuseLocalPool(
	socket: string,
	head: string,
	opts: { trial: boolean; dev: boolean; needPreview: boolean }
): Promise<boolean> {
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
