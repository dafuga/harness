import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { info } from 'node:console';
import { env } from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { TrackerSyncAuthService } from '../../../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerNativeRuntimeService } from '../../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSpokeSyncService } from '../../../../src/services/projects-sessions/TrackerSpokeSyncService';
import {
	observeTrackerTaskTable,
	trackerTaskTable
} from '../../../../src/services/projects-sessions/tracker-native-runtime-service/trackerTaskTable';
import { trackerUpstreamLink } from '../../../../src/services/projects-sessions/tracker-node-service/trackerUpstreamLink';
import type { ModelStatusWorkerOptions, SignedHubCall } from './modelStatusFixture.types';
import {
	modelStatusDoClass,
	modelStatusLibRoot,
	modelStatusTestWorkerSource,
	syntheticModelStatusMarkdowns
} from './modelStatusWorkerSource';

export { syntheticModelStatusMarkdowns };
export type { ModelStatusWorkerOptions, SignedHubCall };

const compatibilityDate = '2026-10-12';

let cachedTestWorkerBundle: Promise<string> | undefined;

function bundleTestWorker(): Promise<string> {
	return (cachedTestWorkerBundle ??= build({
		stdin: {
			contents: modelStatusTestWorkerSource(),
			resolveDir: modelStatusLibRoot,
			loader: 'ts'
		},
		bundle: true,
		format: 'esm',
		target: 'es2022',
		platform: 'neutral',
		external: ['cloudflare:workers'],
		write: false,
		logLevel: 'silent'
	}).then((result) => result.outputFiles[0].text));
}

function buildTestEnv(
	options: ModelStatusWorkerOptions,
	initialNow: number
): Record<string, unknown> {
	const workerEnv: Record<string, unknown> = {
		TRACKER_HUB: {
			type: 'durable-object' as const,
			worker: 'tracker-hub-ms',
			exportName: modelStatusDoClass
		},
		TRACKER_HUB_NODE: { type: 'text' as const, value: options.node ?? 'cloudflare-hub-test' },
		TRACKER_HUB_DO_NAME: { type: 'text' as const, value: 'workers-dev-test' },
		MOCK_INITIAL_NOW: { type: 'text' as const, value: String(initialNow) },
		MODEL_STATUS_DEFAULT_OWNER: { type: 'text' as const, value: options.defaultOwner ?? 'mac' }
	};
	if (options.dbId) workerEnv.TRACKER_HUB_DB_ID = { type: 'text' as const, value: options.dbId };
	if (options.importToken)
		workerEnv.TRACKER_HUB_IMPORT_TOKEN = { type: 'text' as const, value: options.importToken };
	if (options.macNode)
		workerEnv.MODEL_STATUS_MAC_NODE = { type: 'text' as const, value: options.macNode };
	if (options.ingestNodes) {
		workerEnv.MODEL_STATUS_INGEST_NODES = {
			type: 'text' as const,
			value: JSON.stringify(options.ingestNodes)
		};
	}
	for (const [key, value] of Object.entries(options.nodeSecrets ?? {}))
		workerEnv[key] = { type: 'text' as const, value };
	return workerEnv;
}

function sendSignedCall(
	origin: string,
	request: SignedHubCall,
	externalCalls: string[]
): Promise<Response> {
	const url = origin + request.path;
	if (!url.startsWith('http://127.0.0.1:')) externalCalls.push(url);
	const text = request.body === undefined ? undefined : JSON.stringify(request.body);
	const headers = new Headers();
	if (request.bearer) {
		headers.set('authorization', `Bearer ${request.bearer}`);
	} else if (request.secret) {
		const auth = new TrackerSyncAuthService(request.secret);
		headers.set(
			'authorization',
			auth.authorizationHeader(
				{ method: request.method, pathAndQuery: request.path, body: text },
				request.now ?? Date.now()
			)
		);
	}
	if (request.node) headers.set('x-tracker-node', request.node);
	if (text !== undefined) headers.set('content-type', 'application/json');
	return fetch(url, { method: request.method, headers, body: text });
}

async function launchWorker(
	options: ModelStatusWorkerOptions,
	state: { now: number; log: (msg: string) => void; externalCalls: string[] }
) {
	if (options.initialNow !== undefined) state.now = options.initialNow;
	const script = await bundleTestWorker();
	const miniflare = new Miniflare({
		cf: false,
		host: '127.0.0.1',
		...(options.persistPath ? { resourcePersistencePath: options.persistPath } : {}),
		unsafeInspectDurableObjects: true,
		workers: [
			{
				config: {
					name: 'tracker-hub-ms',
					compatibilityDate,
					manifest: {
						mainModule: 'index.js',
						modules: { 'index.js': { type: 'esm' as const, contents: script } }
					},
					env: buildTestEnv(options, state.now) as never,
					exports: {
						[modelStatusDoClass]: { type: 'durable-object' as const, storage: 'sqlite' as const }
					}
				}
			}
		]
	});
	const origin = (await miniflare.ready).origin;
	state.log(`worker started at ${origin}`);
	const setClock = async (nextNow: number) => {
		state.now = nextNow;
		const res = await fetch(origin + '/__mock/clock', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ now: state.now })
		});
		if (!res.ok) throw new Error('failed to update mock clock');
	};
	return {
		origin,
		call: (req: SignedHubCall) => sendSignedCall(origin, req, state.externalCalls),
		setClock,
		advance: (ms: number) => setClock(state.now + ms),
		stop: () => miniflare.dispose()
	};
}

/** Deterministic offline fixture for Branch B7 model-status & routing tests (mock-mode skill). */
export function modelStatusFixture({ mock }: { mock: true }) {
	if (mock !== true || env.NODE_ENV !== 'test' || env.VITEST !== 'true') {
		throw new Error('Model-status MOCK requires Vitest in test mode');
	}
	const logs: string[] = [];
	const state = {
		now: 1_766_000_000_000,
		externalCalls: [] as string[],
		log(message: string) {
			const line = `[MOCK] model-status: ${message}`;
			logs.push(line);
			info(line);
		}
	};
	state.log('offline fixture initialized');
	return {
		logs,
		externalCalls: state.externalCalls,
		now: () => state.now,
		at: (ms: number) => {
			state.now = ms;
		},
		startWorker: (options: ModelStatusWorkerOptions = {}) => launchWorker(options, state)
	};
}

export function createModelStatusSpoke(
	node: string,
	secret: string,
	origin: string,
	clockMs: number
) {
	const database = new DatabaseSync(':memory:');
	let tick = clockMs;
	const runtime = new TrackerNativeRuntimeService(database, {
		node,
		role: 'spoke',
		now: () => (tick += 10),
		storage: { databaseId: () => `spoke-db-${node}` }
	});
	const link = trackerUpstreamLink({ url: origin, nodeScoped: true }, secret, 'hub', false);
	const sync = new TrackerSpokeSyncService({
		store: runtime.store,
		secret: link.secret,
		nodeScoped: link.nodeScoped,
		relayOps: link.relayOps,
		pullWaitSeconds: 0,
		transport: (request) => link.transport(request, new AbortController().signal)
	});
	return {
		database,
		async pull() {
			const pulled = await sync.pull();
			if ('duePolicy' in pulled && pulled.duePolicy !== undefined) {
				observeTrackerTaskTable(runtime.store, pulled.duePolicy);
			}
			return pulled;
		},
		taskTable: () => trackerTaskTable(runtime.store, undefined, tick)
	};
}
