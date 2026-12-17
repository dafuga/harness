import { info } from 'node:console';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { env } from 'node:process';
import type {
	ChiefFenceResult,
	FakeHttpsSink,
	FakeSinkCall,
	FakeSinkContext,
	FakeSinkOutcome
} from './fakeHttpsSink.types';
import type { HubWorkerFixture } from './hubWorkerFixture.types';

export type { FakeHttpsSink, FakeSinkCall, FakeSinkOutcome };

export const chiefTestTokens = {
	importToken: 'synthetic-admin-token-for-b3-tests',
	macSecret: 'synthetic-mac-node-secret-32-bytes',
	spokeSecret: 'synthetic-spoke-node-secret-32-bytes',
	webhookBearer: 'synthetic-webhook-bearer-token'
};

export function chiefHubOptions(
	sinkUrl: string,
	extra: { persistPath?: string; digestIntervalMs?: number } = {}
) {
	return {
		node: 'cloudflare-hub-test',
		dbId: 'b3-synthetic-db',
		importToken: chiefTestTokens.importToken,
		persistPath: extra.persistPath,
		nodeSecrets: {
			TRACKER_NODE_SECRET_DANIEL_PRIMARY_MBP: chiefTestTokens.macSecret,
			TRACKER_NODE_SECRET_DCNUC3: chiefTestTokens.spokeSecret
		},
		vars: {
			TRACKER_JOBS_NODE: 'daniel-primary-mbp',
			TRACKER_CHIEF_WEBHOOK_URL: sinkUrl,
			TRACKER_CHIEF_WEBHOOK_BEARER: chiefTestTokens.webhookBearer,
			TRACKER_CHIEF_DIGEST_INTERVAL_MS: String(extra.digestIntervalMs ?? 120),
			TRACKER_CHIEF_RETRY_MS: '60',
			TRACKER_CHIEF_TIMEOUT_MS: '120'
		}
	};
}

async function okJson<T>(res: Response): Promise<T> {
	if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
	return (await res.json()) as T;
}

export function chiefTestClient(hub: HubWorkerFixture) {
	return {
		owner: async (job: string, owner: 'off' | 'mac' | 'worker', generation: number) =>
			okJson<ChiefFenceResult>(
				await hub.fetch('/admin/job-owner', {
					method: 'POST',
					headers: {
						authorization: `Bearer ${chiefTestTokens.importToken}`,
						'content-type': 'application/json'
					},
					body: JSON.stringify({ job, owner, generation })
				})
			),
		macFence: async (payload: Record<string, unknown>) =>
			okJson<ChiefFenceResult>(
				await hub.send({
					method: 'POST',
					path: '/sync/job-fence',
					node: 'daniel-primary-mbp',
					secret: chiefTestTokens.macSecret,
					text: JSON.stringify(payload)
				})
			),
		spoke: async <T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> =>
			okJson<T>(
				await hub.send({
					method,
					path,
					node: 'dcnuc3',
					secret: chiefTestTokens.spokeSecret,
					...(body !== undefined ? { text: JSON.stringify(body) } : {})
				})
			)
	};
}

/** Deterministic local fake webhook sink for Vitest offline Worker tests. */
export async function fakeHttpsSink({ mock }: { mock: true }): Promise<FakeHttpsSink> {
	if (mock !== true || env.NODE_ENV !== 'test' || env.VITEST !== 'true') {
		throw new Error('Tracker MOCK sink requires Vitest in test mode');
	}
	const calls: FakeSinkCall[] = [];
	const effects: FakeSinkCall[] = [];
	const receipts = new Set<string>();
	const logs: string[] = [];
	const waiters = new Set<() => void>();
	const openResponses = new Set<ServerResponse>();
	let outcome: FakeSinkOutcome = 'online';

	function log(message: string): void {
		const line = `[MOCK] Chief sink ${message}`;
		logs.push(line);
		info(line);
	}

	const ctx: FakeSinkContext = {
		outcome: () => outcome,
		calls,
		effects,
		receipts,
		openResponses,
		log,
		notify: () => waiters.forEach((wake) => wake())
	};
	const server = createServer((req, res) => void handleRequest(req, res, ctx));
	const url = `http://127.0.0.1:${await listenLoopback(server)}/webhook`;
	log(`listening on ${url}`);

	return {
		url,
		calls,
		effects,
		logs,
		setOutcome: (next) => {
			outcome = next;
		},
		waitForEffects: (count, timeoutMs = 4000) =>
			waitUntil(() => effects.length >= count, waiters, timeoutMs),
		stop: async () => {
			openResponses.forEach((res) => res.destroy());
			openResponses.clear();
			await new Promise<void>((resolve) => server.close(() => resolve()));
		}
	};
}

async function handleRequest(
	req: IncomingMessage,
	res: ServerResponse,
	ctx: FakeSinkContext
): Promise<void> {
	const raw = await readBody(req);
	const body = JSON.parse(raw) as Record<string, unknown>;
	const id = String(req.headers['idempotency-key'] ?? body.event_id ?? '');
	const current = ctx.outcome();
	const genHeader = req.headers['x-tracker-fence-generation'];
	const call: FakeSinkCall = {
		id,
		generation: typeof genHeader === 'string' ? genHeader : null,
		authorization: typeof req.headers.authorization === 'string' ? req.headers.authorization : null,
		body,
		outcome: current
	};
	ctx.calls.push(call);
	ctx.log(`${current} ${id}`);
	if (current === 'outage') {
		res.writeHead(503, { 'content-type': 'application/json' });
		res.end(JSON.stringify({ error: 'simulated outage' }));
		return;
	}
	if (current === 'timeout') {
		ctx.openResponses.add(res);
		res.on('close', () => ctx.openResponses.delete(res));
		return;
	}
	if (!ctx.receipts.has(id)) {
		ctx.receipts.add(id);
		ctx.effects.push(call);
		ctx.notify();
	}
	if (current === 'lost-ack') {
		req.socket.destroy();
		return;
	}
	res.writeHead(200, { 'content-type': 'application/json' });
	res.end(JSON.stringify({ ok: true, id }));
}

function readBody(req: IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		req.on('data', (chunk: Buffer) => chunks.push(chunk));
		req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
		req.on('error', reject);
	});
}

function listenLoopback(server: Server): Promise<number> {
	return new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			if (!address || typeof address === 'string') reject(new Error('Failed to bind fake sink'));
			else resolve(address.port);
		});
	});
}

function waitUntil(
	ready: () => boolean,
	waiters: Set<() => void>,
	timeoutMs: number
): Promise<void> {
	if (ready()) return Promise.resolve();
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			waiters.delete(check);
			reject(new Error('Timed out waiting for fake sink effects'));
		}, timeoutMs);
		function check() {
			if (!ready()) return;
			clearTimeout(timer);
			waiters.delete(check);
			resolve();
		}
		waiters.add(check);
	});
}
