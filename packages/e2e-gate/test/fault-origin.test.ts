import { createServer, type Server } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { E2eConfigError, E2eFaultOrigin } from '../src/index';

function startUpstream(): Promise<{ server: Server; port: number }> {
	return new Promise((resolve) => {
		const server = createServer((req, res) => {
			if (req.url === '/manifest.ndjson') {
				res.writeHead(200, { 'content-type': 'application/x-ndjson' });
				res.end(
					[
						JSON.stringify({ id: 'doc-1', size: 1024, missing: false }),
						JSON.stringify({ id: 'doc-2', size: 2048, missing: false })
					].join('\n')
				);
				return;
			}
			res.writeHead(200, { 'content-type': 'application/json' });
			res.end(JSON.stringify({ ok: true, path: req.url }));
		});
		server.listen(0, '127.0.0.1', () => {
			resolve({ server, port: (server.address() as AddressInfo).port });
		});
	});
}

test('E2eFaultOrigin rejects production upstream URLs', () => {
	expect(
		() =>
			new E2eFaultOrigin({
				upstreamUrl: 'https://prod.example.com',
				targetName: 'staging'
			})
	).toThrow(E2eConfigError);
});

test('E2eFaultOrigin injects 503 and missing-file 404 with safe NDJSON logs', async () => {
	const upstream = await startUpstream();
	const dir = await mkdtemp(join(tmpdir(), 'harness-e2e-origin-'));
	const logFile = join(dir, 'origin-requests.ndjson');
	const origin = new E2eFaultOrigin({
		upstreamUrl: `http://127.0.0.1:${upstream.port}`,
		port: 0,
		logFile,
		initialFaults: {
			http503: { rate: 1, pathPrefix: '/api/flaky', retryAfterSeconds: 2, seed: 1 },
			missingFiles: [{ pathPattern: '/files/doc-9', status: 404, times: 1 }]
		}
	});
	try {
		const port = await origin.start();
		const res503 = await fetch(`http://127.0.0.1:${port}/api/flaky?token=abc`, {
			headers: { authorization: 'Bearer super-secret-token' }
		});
		expect(res503.status).toBe(503);
		expect(res503.headers.get('retry-after')).toBe('2');

		const res404 = await fetch(`http://127.0.0.1:${port}/files/doc-9`);
		expect(res404.status).toBe(404);
		const res200 = await fetch(`http://127.0.0.1:${port}/files/doc-9`);
		expect(res200.status).toBe(200);

		const rawLog = await readFile(logFile, 'utf8');
		expect(rawLog).not.toContain('super-secret-token');
		expect(rawLog).not.toContain('Bearer');
		const entries = rawLog
			.trim()
			.split('\n')
			.map((line) => JSON.parse(line) as { status: number; injected: string | null });
		expect(entries.map((e) => [e.status, e.injected])).toEqual([
			[503, 'http-503'],
			[404, 'missing-404'],
			[200, null]
		]);
	} finally {
		await origin.stop();
		await new Promise<void>((resolve) => upstream.server.close(() => resolve()));
		await rm(dir, { recursive: true, force: true });
	}
});

test('E2eFaultOrigin applies NDJSON field transforms for missing-file simulation', async () => {
	const upstream = await startUpstream();
	const origin = new E2eFaultOrigin({
		upstreamUrl: `http://127.0.0.1:${upstream.port}`,
		port: 0,
		initialFaults: {
			jsonTransforms: [
				{
					pathPattern: '/manifest.ndjson',
					matchField: 'id',
					matchValue: 'doc-2',
					patch: { missing: true, size: 0 }
				}
			]
		}
	});
	try {
		const port = await origin.start();
		const manifestRes = await fetch(`http://127.0.0.1:${port}/manifest.ndjson`);
		const lines = (await manifestRes.text())
			.trim()
			.split('\n')
			.map((line) => JSON.parse(line) as { id: string; missing: boolean; size: number });
		expect(lines[0]).toEqual({ id: 'doc-1', size: 1024, missing: false });
		expect(lines[1]).toEqual({ id: 'doc-2', size: 0, missing: true });
	} finally {
		await origin.stop();
		await new Promise<void>((resolve) => upstream.server.close(() => resolve()));
	}
});
