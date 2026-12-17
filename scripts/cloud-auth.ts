import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

async function post(origin: string, action: string, body: unknown) {
	const response = await fetch(origin + '/api/cloud-grants/' + action, {
		method: 'POST',
		redirect: 'error',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(10000)
	});
	if (!response.ok) throw new Error('Request refused or expired');
	return (await response.json()) as Record<string, unknown>;
}

export async function pair(origin: string, display: (code: string) => void) {
	if (new URL(origin).origin !== origin || !origin.startsWith('https://'))
		throw new Error('HTTPS origin required');
	const { id, code, pollToken } = await post(origin, 'request', {});
	if (typeof code !== 'string' || !/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code))
		throw new Error('Invalid code');
	display(code);
	const deadline = Date.now() + 300000;
	while (Date.now() < deadline) {
		const { status, lease } = await post(origin, 'status', { id, pollToken });
		if (
			status === 'approved' &&
			lease &&
			typeof lease === 'object' &&
			'bearer' in lease &&
			typeof lease.bearer === 'string'
		)
			return lease;
		if (status !== 'pending') break;
		await sleep(3000);
	}
	throw new Error('Pairing ended');
}

export async function withLease(lease: object, command: string, args: string[]) {
	const directory = mkdtempSync(join(tmpdir(), 'cloud-auth-'));
	const file = join(directory, 'lease.json');
	const cleanup = () => rmSync(directory, { recursive: true, force: true });
	process.once('exit', cleanup);
	try {
		writeFileSync(file, JSON.stringify(lease), { flag: 'wx', mode: 0o600 });
		const child = spawn(command, args, {
			stdio: 'inherit',
			env: { ...process.env, HARNESS_CLOUD_LEASE_FILE: file }
		});
		const stop = () => {
			cleanup();
			child.kill('SIGTERM');
		};
		const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
		for (const signal of signals) process.once(signal, stop);
		try {
			return await new Promise<number>((resolve, reject) => {
				child.once('error', reject);
				child.once('exit', (code) => resolve(code ?? 1));
			});
		} finally {
			for (const signal of signals) process.off(signal, stop);
		}
	} finally {
		process.off('exit', cleanup);
		cleanup();
	}
}

async function main() {
	const [origin, separator, command, ...args] = process.argv.slice(2);
	if (!process.stderr.isTTY || !command || separator !== '--') {
		console.error(
			'Use a private terminal: bun scripts/cloud-auth.ts https://<hub> -- <worker> [args...]'
		);
		return 2;
	}
	const lease = await pair(origin, (code) =>
		process.stderr.write('Pair on iPhone: ' + code + '\n')
	);
	return withLease(lease, command, args);
}

if (import.meta.main)
	main()
		.then((code) => {
			process.exitCode = code;
		})
		.catch(() => {
			console.error('Cloud authentication or worker launch failed.');
			process.exitCode = 1;
		});
