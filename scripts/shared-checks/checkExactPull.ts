// @harness-uid u_sbz3zzk4fx
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createConnection } from 'node:net';
import { join, resolve } from 'node:path';
import { finished } from 'node:stream/promises';
import { z } from 'zod';
import { runIsolated } from '../../src/utils/reports-media/run-isolated/runIsolated';
import { exactOfferSocket, exactWorkerLifetime, readProtocolLine } from './checkExactOffer';
import { exactReceiptPrefix } from './checkExactReceipt';
import { sharedCheckHome } from './checkQueue';

const oid = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const job = z.tuple([oid, oid, oid, z.string().regex(/^[a-f0-9]{64}$/)]);

async function bridge(home: string) {
	const gone = new AbortController();
	const stop = () => gone.abort();
	process.stdin.once('end', stop);
	process.stdin.resume();
	try {
		const signal = AbortSignal.any([gone.signal, AbortSignal.timeout(60_000)]);
		const socket = await waitForOffer(home, signal);
		try {
			process.stdin.pipe(socket);
			socket.pipe(process.stdout);
			await finished(socket, { writable: false });
		} finally {
			socket.destroy();
		}
	} finally {
		process.stdin.off('end', stop);
		process.stdin.destroy();
	}
}

async function waitForOffer(home: string, signal: AbortSignal) {
	while (true) {
		signal.throwIfAborted();
		const socket = createConnection({ path: exactOfferSocket(home), allowHalfOpen: true });
		try {
			await once(socket, 'connect', { signal });
			return socket;
		} catch (error) {
			socket.destroy();
			if (!['ENOENT', 'ECONNREFUSED'].includes((error as NodeJS.ErrnoException).code ?? ''))
				throw error;
			await Bun.sleep(250);
		}
	}
}

async function pull(remoteCheckout: string, home: string | undefined, signal: AbortSignal) {
	const script = resolve(import.meta.dir, 'checkExactWorker.ts');
	const bridgeScript = remoteCheckout + '/scripts/shared-checks/checkExactPull.ts';
	const quote = (arg: string) => "'" + arg.replaceAll("'", "'\\''") + "'";
	const remote = ['exec "$HOME/.bun/bin/bun"', quote(bridgeScript), 'bridge', home && quote(home)]
		.filter(Boolean)
		.join(' ');
	while (!signal.aborted) {
		await pullOne(remote, script, signal).catch((error: unknown) => {
			if (!signal.aborted && error instanceof Error) console.error(error.message);
		});
		if (!signal.aborted) await Bun.sleep(1000);
	}
}

async function pullOne(remote: string, script: string, signal: AbortSignal) {
	const child = spawn(
		'/usr/bin/ssh',
		[
			'-T',
			'-o',
			'BatchMode=yes',
			'-o',
			'StrictHostKeyChecking=yes',
			'-o',
			'ConnectTimeout=5',
			'-o',
			'ServerAliveInterval=5',
			'-o',
			'ServerAliveCountMax=3',
			'harbor-mbp-2',
			remote
		],
		{ stdio: ['pipe', 'pipe', 'inherit'], signal }
	);
	const disconnected = new AbortController();
	const closed = new Promise<void>((complete) => {
		child.on('error', () => disconnected.abort());
		child.stdin.on('error', () => disconnected.abort());
		child.stdout.once('end', () => disconnected.abort());
		child.once('close', () => {
			disconnected.abort();
			complete();
		});
	});
	try {
		const running = AbortSignal.any([signal, disconnected.signal]);
		const initial = AbortSignal.any([running, AbortSignal.timeout(65_000)]);
		const input = await readProtocolLine(child.stdout, 1024, initial);
		const args = job.parse(JSON.parse(input));
		const receipt = await runPulledCheck(script, args, running);
		if (!running.aborted) child.stdin.end(receipt + '\n');
		await closed;
	} catch (error) {
		if (!disconnected.signal.aborted) throw error;
	} finally {
		child.kill();
		await closed;
	}
}

async function runPulledCheck(script: string, args: string[], signal: AbortSignal) {
	console.error(`${new Date().toISOString()} Starting exact request ${args[1]}.`);
	const result = await runIsolated({
		command: process.execPath,
		args: [script, '--pulled', ...args],
		cwd: process.cwd(),
		env: process.env,
		signal,
		timeoutMs: exactWorkerLifetime,
		log: join(sharedCheckHome, 'logs', `exact-pull-${randomUUID()}.log`),
		maxLogBytes: 2 * 1024 * 1024
	});
	console.error(`Exact request ${args[1]}: ${result.status}. ${result.log.path}`);
	if (result.status !== 'passed') return '';
	const receipts = readFileSync(result.log.path, 'utf8')
		.split(/\r?\n/)
		.filter((line) => line.startsWith(exactReceiptPrefix));
	return receipts.length === 1 ? receipts[0]! : '';
}

if (import.meta.main) {
	const [mode, path, home] = process.argv.slice(2);
	const stop = new AbortController();
	const cancel = () => stop.abort();
	for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(name, cancel);
	try {
		if (mode === 'bridge') await bridge(path ?? sharedCheckHome);
		else if (mode === 'pull' && path?.startsWith('/')) await pull(path, home, stop.signal);
		else throw new Error('Use pull with the absolute path to the checkout on harbor-mbp-2.');
	} catch (error) {
		if (!(error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name)))
			console.error(error instanceof Error ? error.message : 'Exact pull failed.');
		process.exitCode = 75;
	}
}
