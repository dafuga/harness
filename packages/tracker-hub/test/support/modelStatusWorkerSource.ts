import { fileURLToPath } from 'node:url';

export const modelStatusLibRoot = fileURLToPath(
	new URL('../../src/lib/projects-sessions/', import.meta.url)
);
export const modelStatusDoClass = 'ModelStatusHubObject';

export const syntheticModelStatusMarkdowns = {
	neonWithRules: [
		'## DEFAULT = GEMINI 4 NEON (CURRENT)',
		'',
		'### Task-type rules',
		'| Task | Model |',
		'| --- | --- |',
		'| Coordinator / Orchestrator | Claude Opus 4.7 high |',
		'| Design | Claude Sonnet 5.5 medium |',
		'| Deploys | BuildFlexity: Opus 4.7 high; Others: Sonnet 5.5 high |'
	].join('\n'),
	emberWithEscapes: [
		'## EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY (CURRENT)',
		'- Map escape keywords: payments, migration, auth',
		'',
		'### Task-type rules',
		'| Task | Model |',
		'| --- | --- |',
		'| Coordinator | Opus 4.7 high |',
		'| Design | Sonnet 5.5 medium |'
	].join('\n'),
	astraDefault: '## EVERY SESSION ON ASTRA MEDIUM, EXCEPT CHIEF OF STAFF\n',
	antigravityDefault: '## DEFAULT = ANTIGRAVITY CLAUDE AND GPT (CURRENT)\n',
	malformedEmpty: '# Random Notes\n\nNo model status rules declared here.\n'
} as const;

function workerImports(): string {
	return [
		`import { DurableObject } from 'cloudflare:workers';`,
		`import { forwardVerified, isAdminPath, readCaller } from ${JSON.stringify(modelStatusLibRoot + 'protocol/hubGate.ts')};`,
		`import { rawPathAndQuery, readTrackerHubBody, hubErrorResponse } from ${JSON.stringify(modelStatusLibRoot + 'protocol/hubHttp.ts')};`,
		`import { TrackerHubRouter } from ${JSON.stringify(modelStatusLibRoot + 'protocol/TrackerHubRouter.ts')};`,
		`import { TrackerHubSqlStore } from ${JSON.stringify(modelStatusLibRoot + 'store/TrackerHubSqlStore.ts')};`,
		`import { ModelStatusSqlStore } from ${JSON.stringify(modelStatusLibRoot + 'model-status/ModelStatusSqlStore.ts')};`,
		`import { ModelStatusFenceStore } from ${JSON.stringify(modelStatusLibRoot + 'model-status/modelStatusFenceAdapter.ts')};`,
		`import { routeModelStatus, modelStatusPullPolicy } from ${JSON.stringify(modelStatusLibRoot + 'model-status/modelStatusRoutes.ts')};`
	].join('\n');
}

function workerClassHeader(): string {
	return `
export class ${modelStatusDoClass} extends DurableObject {
	constructor(state, env) {
		super(state, env);
		this.nowMs = Number(env.MOCK_INITIAL_NOW || Date.now());
		const now = () => this.nowMs;
		this.hubStore = new TrackerHubSqlStore(state.storage, { node: env.TRACKER_HUB_NODE, dbId: env.TRACKER_HUB_DB_ID, now });
		this.router = new TrackerHubRouter(this.hubStore, now);
		this.modelStatus = new ModelStatusSqlStore(state.storage, now);
		this.fence = new ModelStatusFenceStore(state.storage, { now, defaultOwner: env.MODEL_STATUS_DEFAULT_OWNER || 'mac' });
		this.macNode = env.MODEL_STATUS_MAC_NODE || undefined;
		this.ingestNodes = env.MODEL_STATUS_INGEST_NODES ? JSON.parse(env.MODEL_STATUS_INGEST_NODES) : undefined;
	}`;
}

function workerFetchAndExport(): string {
	return `
	async fetch(request) {
		const pathAndQuery = rawPathAndQuery(request.url);
		const path = pathAndQuery.split('?', 1)[0];
		if (request.method === 'POST' && path === '/__mock/clock') {
			this.nowMs = Number(JSON.parse(await request.text()).now);
			return new Response(JSON.stringify({ ok: true, now: this.nowMs }), { headers: { 'content-type': 'application/json' } });
		}
		try {
			const caller = readCaller(request);
			const admin = isAdminPath(pathAndQuery);
			if (caller && admin === (caller.verified === 'admin') && !this.hubStore.isRevoked(caller.key)) {
				const peer = request.headers.get('x-tracker-node') || (admin ? 'admin' : '?');
				const isModelRoute = path === '/sync/model-status' || path === '/sync/model-status/route' || path === '/sync/job-fence' || path === '/admin/job-owner';
				if (isModelRoute) {
					const body = request.method === 'POST' ? await readTrackerHubBody(request) : '';
					const handled = routeModelStatus(
						{ store: this.modelStatus, fence: this.fence, dbId: this.hubStore.dbId, maxSeq: () => this.hubStore.maxSeq(), now: () => this.nowMs, macNode: this.macNode, ingestNodes: this.ingestNodes },
						{ method: request.method, path, body, caller: { peer, admin, scoped: caller.verified === 'node' } }
					);
					if (handled) return handled;
				}
			}
			const response = await this.router.handle(request);
			if (request.method === 'GET' && path === '/sync/pull' && response.status === 200) {
				const policy = modelStatusPullPolicy(this.modelStatus, this.nowMs);
				if (policy) {
					const payload = await response.json();
					payload.due_policy = policy;
					return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
				}
			}
			return response;
		} catch (error) {
			return hubErrorResponse(request, error);
		}
	}
}
export default {
	fetch(request, env) {
		const path = rawPathAndQuery(request.url).split('?', 1)[0];
		const stub = () => env.TRACKER_HUB.get(env.TRACKER_HUB.idFromName(env.TRACKER_HUB_DO_NAME || 'authoritative'));
		if (request.method === 'POST' && path === '/__mock/clock') return stub().fetch(request);
		return forwardVerified(request, env, stub);
	}
};`;
}

export function modelStatusTestWorkerSource(): string {
	return `${workerImports()}\n${workerClassHeader()}\n${workerFetchAndExport()}`;
}
