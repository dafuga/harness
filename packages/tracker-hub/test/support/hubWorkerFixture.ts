import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { TrackerSyncAuthService } from '../../../../src/services/networking-security/TrackerSyncAuthService';
import type {
	HubWorkerFixture,
	HubWorkerOptions,
	SignedRequestOptions
} from './hubWorkerFixture.types';

const entry = fileURLToPath(new URL('../../src/index.ts', import.meta.url));
const className = 'TrackerHubObject';
const compatibilityDate = '2026-10-12';
const objectWorker = 'tracker-hub';

export type { HubWorkerFixture, HubWorkerOptions, SignedRequestOptions };

let cachedBundle: Promise<string> | undefined;

function bundleWorker(): Promise<string> {
	return (cachedBundle ??= build({
		entryPoints: [entry],
		bundle: true,
		format: 'esm',
		target: 'es2022',
		platform: 'neutral',
		external: ['cloudflare:workers'],
		write: false,
		logLevel: 'silent'
	}).then((result) => result.outputFiles[0].text));
}

function buildWorkerEnv(options: HubWorkerOptions, defaultSecret: string): Record<string, unknown> {
	const env: Record<string, unknown> = {
		TRACKER_HUB: { type: 'durable-object' as const, worker: objectWorker, exportName: className },
		TRACKER_HUB_NODE: { type: 'text' as const, value: options.node ?? 'cloudflare-hub' },
		TRACKER_HUB_DO_NAME: { type: 'text' as const, value: 'authoritative' }
	};
	if (options.dbId) env.TRACKER_HUB_DB_ID = { type: 'text' as const, value: options.dbId };
	if (options.importToken) {
		env.TRACKER_HUB_IMPORT_TOKEN = { type: 'text' as const, value: options.importToken };
	}
	if (options.syncSecret !== '') {
		env.TRACKER_SYNC_SECRET = { type: 'text' as const, value: defaultSecret };
	}
	for (const [key, value] of Object.entries(options.nodeSecrets ?? {})) {
		env[key] = { type: 'text' as const, value };
	}
	for (const [key, value] of Object.entries(options.vars ?? {})) {
		env[key] = { type: 'text' as const, value };
	}
	return env;
}

/** A live object keeps the secrets it started with, so a stale object runs as its own worker. */
function hubWorkers(script: string, env: Record<string, unknown>, options: HubWorkerOptions) {
	const object = workerDefinition(script, objectWorker, env);
	if (!options.staleObjectSecrets) return [object];
	const stale = buildWorkerEnv({ ...options, importToken: undefined, nodeSecrets: {} }, '');
	for (const [key, value] of Object.entries(options.staleObjectSecrets)) {
		stale[key] = { type: 'text' as const, value };
	}
	return [
		workerDefinition(script, 'tracker-hub-entry', env),
		workerDefinition(script, objectWorker, stale)
	];
}

function workerDefinition(script: string, name: string, env: Record<string, unknown>) {
	return {
		config: {
			name,
			compatibilityDate,
			manifest: {
				mainModule: 'index.js',
				modules: { 'index.js': { type: 'esm' as const, contents: script } }
			},
			env: env as never,
			exports: {
				[className]: { type: 'durable-object' as const, storage: 'sqlite' as const }
			}
		}
	};
}

export async function startHubWorker(options: HubWorkerOptions = {}): Promise<HubWorkerFixture> {
	const script = await bundleWorker();
	const defaultSecret = options.syncSecret ?? 'synthetic-shared-hub-secret-for-tests-32b';
	const env = buildWorkerEnv(options, defaultSecret);
	const miniflare = new Miniflare({
		cf: false,
		host: '127.0.0.1',
		...(options.persistPath ? { resourcePersistencePath: options.persistPath } : {}),
		unsafeInspectDurableObjects: true,
		workers: hubWorkers(script, env, options)
	});
	const origin = (await miniflare.ready).origin;
	return {
		origin,
		fetch: (path, init) => fetch(origin + path, init),
		send: (request) => sendSigned(origin, defaultSecret, request),
		query: async <T extends Record<string, SqlStorageValue>>(
			sql: string,
			...bindings: unknown[]
		) => {
			const storage = await miniflare.unsafeGetDurableObjectStorage('tracker-hub', className, {
				name: 'authoritative'
			});
			return storage.exec<T>(sql, ...bindings);
		},
		stop: () => miniflare.dispose()
	};
}

function sendSigned(origin: string, defaultSecret: string, options: SignedRequestOptions) {
	const auth = new TrackerSyncAuthService(options.secret ?? defaultSecret);
	const body = options.text;
	const headers = new Headers({
		authorization: auth.authorizationHeader(
			{ method: options.method, pathAndQuery: options.path, body },
			options.now ?? Date.now()
		)
	});
	if (options.node !== null) headers.set('x-tracker-node', options.node ?? 'fixture-spoke');
	if (body !== undefined) headers.set('content-type', 'application/json');
	return fetch(origin + options.path, { method: options.method, headers, body });
}
