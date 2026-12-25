import type { Delivery } from './jobWorker.types';
import { build } from 'esbuild';
import { Miniflare, type Request as LocalRequest, Response as LocalResponse } from 'miniflare';
import { expect } from 'vitest';
import { TrackerSyncAuthService } from '../../../../src/services/networking-security/TrackerSyncAuthService';

const secret = 'mock-scoped-primary';
// Keep signed requests and the DO clock aligned, outside Lisbon quiet hours.
export const noon = Date.parse('2036-12-18T12:00:00Z');
const sink = 'https://tracker-sink.invalid';

const agentBindings = {
	TRACKER_AGENT_OWNER_NODE: { type: 'text', value: 'primary' },
	TRACKER_AGENT_OWNER_ID: { type: 'text', value: 'owner' },
	TRACKER_NODE_SECRET_OTHER: { type: 'text', value: 'mock-scoped-other' },
	TRACKER_SYNC_SECRET: { type: 'text', value: 'mock-shared-secret' }
} as const;
async function createWorker(environment: string, delivery?: Delivery) {
	const { receipts, handler, result } = await bundle(delivery);
	const mf = new Miniflare({
		cf: false,
		host: '127.0.0.1',
		workers: [
			{
				dev: {
					outboundService: {
						type: 'fetcher',
						handler: delivery?.handler ?? (() => new LocalResponse(null, { status: 403 }))
					}
				},
				config: {
					name: 'hub',
					compatibilityFlags: ['nodejs_compat'],
					compatibilityDate: '2026-10-12',
					manifest: {
						mainModule: 'index.js',
						modules: { 'index.js': { type: 'esm', contents: result.outputFiles[0].text } }
					},
					env: {
						TRACKER_HUB: { type: 'durable-object', worker: 'hub', exportName: 'TrackerHubObject' },
						TRACKER_BACKUPS: { type: 'r2', name: 'mock-backup' },
						...(delivery
							? {
									TRACKER_CHIEF_WEBHOOK_URL: {
										type: 'text' as const,
										value: 'https://chief.invalid/events'
									},
									TRACKER_WEB_PUSH_CONFIG: { type: 'text' as const, value: delivery.config }
								}
							: {}),
						TRACKER_REHEARSAL_SINK: { type: 'fetcher', handler },
						TRACKER_ENV: {
							type: 'text',
							value: environment === 'live' ? 'production' : environment
						},
						TRACKER_HUB_DO_NAME: {
							type: 'text',
							value: environment === 'live' ? 'authoritative' : 'workers-dev-test'
						},
						TRACKER_JOBS_NODE: { type: 'text', value: 'primary' },
						...agentBindings,
						TRACKER_NODE_SECRET_PRIMARY: { type: 'text', value: secret },
						TRACKER_HUB_IMPORT_TOKEN: { type: 'text', value: 'mock-admin' }
					},
					exports: { TrackerHubObject: { type: 'durable-object', storage: 'sqlite' } }
				}
			}
		]
	});
	return { mf, receipts };
}
export async function fixture(environment = 'test', delivery?: Delivery) {
	const { mf, receipts } = await createWorker(environment, delivery);
	const call = async (path: string, input?: unknown) => {
		const body = JSON.stringify(input);
		const method = body ? 'POST' : 'GET';
		const authorization = path.startsWith('/admin/')
			? 'Bearer mock-admin'
			: new TrackerSyncAuthService(secret).authorizationHeader(
					{ method, pathAndQuery: path, body },
					noon
				);
		return mf.dispatchFetch('http://localhost' + path, {
			method,
			body,
			headers: { authorization, 'x-tracker-node': 'primary' }
		});
	};
	async function enable(job: string) {
		expect(
			await (await call('/admin/job-owner', { job, generation: 0, owner: 'worker' })).json()
		).toMatchObject({ allowed: true });
	}
	return { mf, call, enable, receipts };
}

async function bundle(delivery?: Delivery) {
	const receipts: Array<{ path: string; body: unknown }> = [];
	async function handler(request: LocalRequest) {
		const url = new URL(request.url);
		if (url.origin !== sink || request.method !== 'POST')
			return new LocalResponse(null, { status: 403 });
		receipts.push({ path: url.pathname, body: await request.json() });
		return new LocalResponse(null, { status: 204 });
	}
	const result = await build({
		banner: { js: 'Date.now = () => ' + noon + ';' },
		entryPoints: [
			delivery ? 'src/lib/projects-sessions/protocol/productionWorker.ts' : 'src/index.ts'
		],
		bundle: true,
		format: 'esm',
		platform: 'neutral',
		external: ['cloudflare:workers', 'node:crypto'],
		write: false
	});
	return { receipts, handler, result };
}
