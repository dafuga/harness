import { createServer, request as httpRequest, type Server } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	E2eNetworkGate,
	getNetworkProfile,
	isScheduleOffline,
	seededRandom,
	SharedBandwidthLimiter
} from '../src/index';

function startEchoServer(): Promise<{ server: Server; port: number }> {
	return new Promise((resolve) => {
		const server = createServer((req, res) => {
			res.writeHead(200, { 'content-type': 'text/plain' });
			res.end(`ok:${req.url}`);
		});
		server.listen(0, '127.0.0.1', () => {
			resolve({ server, port: (server.address() as AddressInfo).port });
		});
	});
}

function proxyGet(proxyPort: number, targetUrl: string): Promise<{ status: number; body: string }> {
	return new Promise((resolve, reject) => {
		const req = httpRequest(
			{ host: '127.0.0.1', port: proxyPort, method: 'GET', path: targetUrl },
			(res) => {
				const chunks: Buffer[] = [];
				res.on('data', (c: Buffer) => chunks.push(c));
				res.on('end', () =>
					resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') })
				);
			}
		);
		req.on('error', reject);
		req.end();
	});
}

test('seededRandom is deterministic and flaky schedule alternates online/offline', () => {
	const a = seededRandom(42);
	const b = seededRandom(42);
	expect([a(), a(), a()]).toEqual([b(), b(), b()]);

	const flaky = getNetworkProfile('flaky');
	expect(isScheduleOffline(flaky, 1_000)).toBe(false);
	expect(isScheduleOffline(flaky, 22_000)).toBe(true);
	expect(isScheduleOffline(flaky, 30_000)).toBe(false);
	expect(isScheduleOffline(flaky, 50_000)).toBe(true);
	expect(isScheduleOffline(getNetworkProfile('offline'), 0)).toBe(true);
});

test('SharedBandwidthLimiter serializes concurrent callers on one pipe', () => {
	const limiter = new SharedBandwidthLimiter(1000);
	const first = limiter.scheduleDelayMs(500, 10_000);
	const second = limiter.scheduleDelayMs(500, 10_000);
	expect(first).toBe(500);
	expect(second).toBe(1000);
});

test('E2eNetworkGate proxies loopback, blocks disallowed hosts, and serves control API', async () => {
	const echo = await startEchoServer();
	const gate = new E2eNetworkGate({ port: 0, controlPort: 0, profile: 'good-lte', seed: 7 });
	try {
		const { proxyPort, controlPort } = await gate.start();
		const blocked = await proxyGet(proxyPort, 'http://prod.example.com/secret');
		expect(blocked.status).toBe(403);

		const ok = await proxyGet(proxyPort, `http://127.0.0.1:${echo.port}/hello`);
		expect(ok.status).toBe(200);
		expect(ok.body).toBe('ok:/hello');

		const statusRes = await fetch(`http://127.0.0.1:${controlPort}/status`);
		const stats = (await statusRes.json()) as {
			requests: number;
			dropped: number;
			profile: string;
		};
		expect(stats.profile).toBe('good-lte');
		expect(stats.requests).toBe(2);
		expect(stats.dropped).toBe(1);

		const resetRes = await fetch(`http://127.0.0.1:${controlPort}/stats/reset`, { method: 'POST' });
		const resetStats = (await resetRes.json()) as { requests: number };
		expect(resetStats.requests).toBe(0);

		const profileRes = await fetch(`http://127.0.0.1:${controlPort}/profile`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ name: 'bad-lte', seed: 9 })
		});
		const updated = (await profileRes.json()) as { profile: string; seed: number };
		expect(updated.profile).toBe('bad-lte');
		expect(updated.seed).toBe(9);
	} finally {
		await gate.stop();
		await new Promise<void>((resolve) => echo.server.close(() => resolve()));
	}
});

test('E2eNetworkGate state file fails closed when missing or corrupt', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'harness-e2e-state-'));
	const stateFile = join(dir, 'state.json');
	const gate = new E2eNetworkGate({ port: 0, controlPort: 0, stateFile });
	try {
		await gate.start();
		expect(gate.isOffline()).toBe(true);

		await writeFile(stateFile, JSON.stringify({ profile: '3g', seed: 3, offline: false }));
		await new Promise((r) => setTimeout(r, 150));
		expect(gate.isOffline()).toBe(false);
		expect(gate.getStats().profile).toBe('3g');

		await writeFile(stateFile, '{corrupt');
		await new Promise((r) => setTimeout(r, 150));
		expect(gate.isOffline()).toBe(true);
	} finally {
		await gate.stop();
		await rm(dir, { recursive: true, force: true });
	}
});
