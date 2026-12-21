import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { ActiveWarmPoolRecord, PoolStatusPayload } from './checkUnitPoolState.types';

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
