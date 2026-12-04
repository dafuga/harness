// @harness-uid u_sbz3zzk4fx
import { Buffer } from 'node:buffer';
import { chmodSync, lstatSync, unlinkSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { join } from 'node:path';
import type { Readable } from 'node:stream';

// Node timers require a signed 32-bit delay. Individual checks have their own limits.
export const exactWorkerLifetime = 2 ** 31 - 1;

export function exactOfferSocket(home: string): string {
	return join(home, 'exact-pull.sock');
}

export async function offerExactCheck(
	home: string,
	job: string[],
	signal: AbortSignal,
	onClaim?: () => void
) {
	signal.throwIfAborted();
	const path = exactOfferSocket(home);
	if (lstatSync(path, { throwIfNoEntry: false })?.isSocket()) unlinkSync(path);
	const unavailable = AbortSignal.timeout(10_000);
	const server = createServer({ allowHalfOpen: true });
	try {
		const worker = await new Promise<Socket>((resolve, reject) => {
			server.once('error', reject);
			server.listen(path, () => {
				try {
					chmodSync(path, 0o600);
				} catch (error) {
					reject(error);
				}
			});
			const waiting = AbortSignal.any([signal, unavailable]);
			waiting.addEventListener('abort', () => reject(waiting.reason), { once: true });
			server.on('connection', (socket) => {
				if (!server.listening) return socket.destroy();
				server.close();
				resolve(socket);
			});
		});
		try {
			const receipt = readProtocolLine(worker, 2 * 1024 * 1024, signal);
			worker.write(JSON.stringify(job) + '\n');
			onClaim?.();
			return await receipt;
		} finally {
			worker.destroy();
		}
	} finally {
		server.close();
	}
}

export function readProtocolLine(stream: Readable, limit: number, signal: AbortSignal) {
	return new Promise<string>((resolve, reject) => {
		const chunks: Buffer[] = [];
		let size = 0;
		const receive = (chunk: Buffer) => {
			size += chunk.length;
			if (size > limit) return fail(new Error('Exact worker message exceeded its limit.'));
			const newline = chunk.indexOf(10);
			chunks.push(newline < 0 ? chunk : chunk.subarray(0, newline));
			if (newline < 0) return;
			clean();
			resolve(Buffer.concat(chunks).toString('utf8'));
		};
		const fail = (error: Error) => {
			clean();
			reject(error);
		};
		const end = () => fail(new Error('Exact worker connection closed.'));
		const abort = () => fail(signal.reason);
		const clean = () => {
			stream.off('data', receive).off('error', fail).off('end', end).off('close', end);
			signal.removeEventListener('abort', abort);
		};
		stream.on('data', receive).once('error', fail).once('end', end).once('close', end);
		signal.addEventListener('abort', abort, { once: true });
		if (signal.aborted) abort();
	});
}
