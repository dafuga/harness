import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { info } from 'node:console';
import { env } from 'node:process';
import { fileURLToPath } from 'node:url';
import { TrackerSyncAuthService } from '../../../../src/services/networking-security/TrackerSyncAuthService';
import type {
	PhoneReplicaFixture,
	PhoneReplicaFixtureOptions,
	SignedPhoneRequest
} from './phoneReplicaFixture.types';
import { phoneReplicaTestWorkerSource } from './phoneReplicaTestWorker';

export type { PhoneReplicaFixture, PhoneReplicaFixtureOptions, SignedPhoneRequest };

const srcDir = fileURLToPath(new URL('../../src/', import.meta.url));
const className = 'TrackerHubPhoneTestObject';
const compatibilityDate = '2026-10-12';

let cachedBundle: Promise<string> | undefined;

function bundleFixtureWorker(): Promise<string> {
	return (cachedBundle ??= build({
		stdin: { contents: phoneReplicaTestWorkerSource, resolveDir: srcDir, loader: 'ts' },
		bundle: true,
		format: 'esm',
		target: 'es2022',
		platform: 'neutral',
		external: ['cloudflare:workers'],
		write: false,
		logLevel: 'silent'
	}).then((result) => result.outputFiles[0].text));
}

function buildWorkerEnv(
	options: PhoneReplicaFixtureOptions,
	importToken: string
): Record<string, unknown> {
	const workerEnv: Record<string, unknown> = {
		TRACKER_HUB: { type: 'durable-object' as const, worker: 'tracker-hub', exportName: className },
		TRACKER_HUB_NODE: { type: 'text' as const, value: 'cloudflare-hub' },
		TRACKER_HUB_IMPORT_TOKEN: { type: 'text' as const, value: importToken },
		TRACKER_JOBS_NODE: { type: 'text' as const, value: options.jobsNode ?? 'primary-mac' },
		MOCK_INITIAL_NOW: { type: 'text' as const, value: String(options.initialNow ?? Date.now()) }
	};
	if (options.dbId) workerEnv.TRACKER_HUB_DB_ID = { type: 'text' as const, value: options.dbId };
	for (const [key, value] of Object.entries(options.nodeSecrets ?? {})) {
		workerEnv[key] = { type: 'text' as const, value };
	}
	return workerEnv;
}

export async function startPhoneReplicaFixture(
	options: PhoneReplicaFixtureOptions
): Promise<PhoneReplicaFixture> {
	if (options.mock !== true || env.NODE_ENV !== 'test' || env.VITEST !== 'true') {
		throw new Error('PhoneReplica MOCK fixture requires Vitest in test mode');
	}
	const logs: string[] = [];
	const line = '[MOCK] PhoneReplica starting offline Cloudflare DO fixture';
	logs.push(line);
	info(line);
	const script = await bundleFixtureWorker();
	const importToken = options.importToken ?? 'synthetic-phone-replica-admin-token-32b';
	const miniflare = new Miniflare({
		cf: false,
		host: '127.0.0.1',
		...(options.persistPath ? { resourcePersistencePath: options.persistPath } : {}),
		workers: [
			{
				config: {
					name: 'tracker-hub',
					compatibilityDate,
					manifest: {
						mainModule: 'index.js',
						modules: { 'index.js': { type: 'esm' as const, contents: script } }
					},
					env: buildWorkerEnv(options, importToken) as never,
					exports: {
						[className]: { type: 'durable-object' as const, storage: 'sqlite' as const }
					}
				}
			}
		]
	});
	const origin = (await miniflare.ready).origin;
	return createFixtureClient(origin, importToken, logs, miniflare);
}

function createFixtureClient(
	origin: string,
	importToken: string,
	logs: string[],
	miniflare: Miniflare
): PhoneReplicaFixture {
	return {
		origin,
		logs,
		fetch: (path, init) => fetch(origin + path, init),
		send: (request) => sendSignedPhone(origin, request),
		admin: (path, body, token = importToken) =>
			fetch(origin + path, {
				method: 'POST',
				headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
				body: JSON.stringify(body)
			}),
		advanceClock: async (advanceMs: number) => {
			await fetch(origin + '/admin/mock-clock', {
				method: 'POST',
				headers: { authorization: `Bearer ${importToken}`, 'content-type': 'application/json' },
				body: JSON.stringify({ advanceMs })
			});
		},
		stop: () => miniflare.dispose()
	};
}

function sendSignedPhone(origin: string, options: SignedPhoneRequest): Promise<Response> {
	const auth = new TrackerSyncAuthService(options.secret);
	const headers = new Headers(options.headers);
	headers.set(
		'authorization',
		auth.authorizationHeader(
			{ method: options.method, pathAndQuery: options.path, body: options.text },
			options.now ?? Date.now()
		)
	);
	headers.set('x-tracker-node', options.node);
	if (options.text !== undefined) headers.set('content-type', 'application/json');
	return fetch(origin + options.path, { method: options.method, headers, body: options.text });
}
