import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test, vi } from 'vitest';
import { runTrackerHostWork } from '../../../src/commands/projects-sessions/tracker-command/runTrackerHostWork';
import type { TrackerNodeConfig } from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeConfig.types';

const previousRunId = process.env.TRACKER_RUN_ID;

afterEach(() => {
	if (previousRunId === undefined) delete process.env.TRACKER_RUN_ID;
	else process.env.TRACKER_RUN_ID = previousRunId;
	vi.restoreAllMocks();
});

async function startStubHub(responder: (attempt: number, method: string) => number) {
	let postCount = 0;
	const server = createServer((req, res) => {
		const method = req.method ?? 'GET';
		req.resume();
		req.on('end', () => {
			if (method === 'POST') postCount++;
			const status = responder(postCount, method);
			res.writeHead(status, { 'content-type': 'application/json' });
			res.end(JSON.stringify(status === 200 ? { ok: true } : { error: `status ${status}` }));
		});
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address() as AddressInfo;
	const config = {
		node: 'daniel-primary-mbp',
		role: 'primary',
		apiPort: port
	} as unknown as TrackerNodeConfig;
	return {
		config,
		getPostCount: () => postCount,
		close: () => new Promise<void>((resolve) => server.close(() => resolve()))
	};
}

test('runTrackerHostWork survives transient lease renewal failures within the lease window', async () => {
	process.env.TRACKER_RUN_ID = '476';
	const hub = await startStubHub((attempt, method) => {
		if (method === 'DELETE') return 200;
		// Initial claim succeeds (1), next two renewals fail with 503 (2, 3), fourth succeeds (4)
		return attempt === 2 || attempt === 3 ? 503 : 200;
	});
	try {
		const code = await runTrackerHostWork(
			['ssh', 'harbor-mbp-2', '--', '/bin/sh', '-c', 'sleep 0.25'],
			hub.config,
			{ renewMs: 40, leaseMs: 400 }
		);
		expect(code).toBe(0);
		expect(hub.getPostCount()).toBeGreaterThanOrEqual(4);
	} finally {
		await hub.close();
	}
});

test('runTrackerHostWork terminates the command and logs the cause when lease renewal fails past lease expiry', async () => {
	process.env.TRACKER_RUN_ID = '476';
	const errors: string[] = [];
	vi.spyOn(console, 'error').mockImplementation((...args) => {
		errors.push(args.map(String).join(' '));
	});
	const hub = await startStubHub((attempt, method) => {
		if (method === 'DELETE') return 200;
		return attempt === 1 ? 200 : 503;
	});
	try {
		const code = await runTrackerHostWork(
			['ssh', 'harbor-mbp-2', '--', '/bin/sh', '-c', 'sleep 5'],
			hub.config,
			{ renewMs: 30, leaseMs: 90 }
		);
		expect(code).not.toBe(0);
		expect(errors.join('\n')).toContain('host work lease could not be renewed');
		expect(errors.join('\n')).toContain('HTTP 503');
	} finally {
		await hub.close();
	}
});

test('runTrackerHostWork stops immediately on a permanent 409 lease refusal', async () => {
	process.env.TRACKER_RUN_ID = '476';
	const errors: string[] = [];
	vi.spyOn(console, 'error').mockImplementation((...args) => {
		errors.push(args.map(String).join(' '));
	});
	const hub = await startStubHub((attempt, method) => {
		if (method === 'DELETE') return 200;
		return attempt === 1 ? 200 : 409;
	});
	try {
		const started = Date.now();
		const code = await runTrackerHostWork(
			['ssh', 'harbor-mbp-2', '--', '/bin/sh', '-c', 'sleep 5'],
			hub.config,
			{ renewMs: 30, leaseMs: 2000 }
		);
		expect(code).not.toBe(0);
		expect(Date.now() - started).toBeLessThan(1000);
		expect(errors.join('\n')).toContain('HTTP 409');
	} finally {
		await hub.close();
	}
});
