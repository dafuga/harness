import { checkOwnComputerKey } from '@dafuga01/factory-runtime/modules/checkOwnComputerKey';
import { controlRoot, routeAgentControl } from './agentControlRoutes';
import { importSnapshot } from '../store/importSnapshot';
import type {
	TrackerHubEnv,
	TrackerHubPayload
} from '../../../models/projects-sessions/TrackerHub.types';
import type { JobStore } from '../store/jobFence.types';
import { routeAdminBackup } from '../backup/BackupServerFactory';
import { modelPolicyReceiptPath } from '../model-status/modelPolicyReceipt';
import { ModelPolicyReceiptStore } from '../model-status/ModelPolicyReceiptStore';
import { ModelStatusSqlStore } from '../model-status/ModelStatusSqlStore';
import { routeModelStatus, modelStatusPullPolicy } from '../model-status/modelStatusRoutes';
import { TasksServerFactory } from './TrackerHubRouter';
import { OutgoingDraftJob } from '../reviews-drafts/OutgoingDraftJob';
import {
	handleAgentDraftRoute,
	handleOwnerDraftRoute,
	OUTGOING_DRAFT_OWNER_PATH,
	OUTGOING_DRAFT_SYNC_PATH
} from '../reviews-drafts/reviewsDraftsRoutes';
import { readCaller } from './hubGate';
import {
	rawPathAndQuery,
	readTrackerHubBody,
	trackerHubResponse,
	hubErrorResponse
} from './hubHttp';
import { workerAdapters } from './workerAdapters';
import { backupDeps, jobsEnabled } from './workerSchedule';

const modelStatusPaths = new Set([
	'/sync/model-status',
	'/sync/model-status/route',
	modelPolicyReceiptPath
]);

function jobFor(path: string) {
	if (path.startsWith(controlRoot)) return 'starts';
	if (path.startsWith('/admin/backup/')) return 'backup';
	if (modelStatusPaths.has(path)) return 'model-status';
	if (path === '/phone-replica/v1' || path === '/phone-replica/v1/write') return 'phone-replica';
	if (
		path === OUTGOING_DRAFT_OWNER_PATH ||
		path === OUTGOING_DRAFT_SYNC_PATH ||
		path.startsWith(OUTGOING_DRAFT_SYNC_PATH + '/')
	)
		return 'drafts';
}

export async function workerJobs(
	request: Request,
	{ state, store, env }: { state: DurableObjectState; store: JobStore; env: TrackerHubEnv },
	fallback: () => Promise<Response>
) {
	if (rawPathAndQuery(request.url) === '/admin/import/snapshot')
		return importSnapshot(request, state, store);
	if (!jobsEnabled(env)) return fallback();
	const pathAndQuery = rawPathAndQuery(request.url);
	const path = pathAndQuery.split('?')[0];
	const job = jobFor(path);
	if (!job) {
		const response = await fallback();
		return path === '/sync/pull' && request.method === 'GET'
			? appendPolicy(store, state, response)
			: response;
	}
	try {
		const body = request.method === 'POST' ? await readTrackerHubBody(request) : '';
		return await state.blockConcurrencyWhile(async () => {
			const caller = readCaller(request);
			const peer = request.headers.get('x-tracker-node') ?? '';
			const allowed =
				job === 'backup'
					? caller?.verified === 'admin' && !store.isRevoked(caller.key)
					: checkOwnComputerKey((key) => store.isRevoked(key))(caller, peer).allowed;
			if (!allowed) return trackerHubResponse(401, { error: 'unauthorized' });
			if (!store.jobs.run(job, () => true))
				return trackerHubResponse(503, { error: 'job inactive' });
			const result = await dispatch(
				{ request, path, pathAndQuery, body, peer, job },
				state.storage,
				store,
				env
			).catch((error) => hubErrorResponse(request, error));
			return result ?? trackerHubResponse(404, { error: 'not found' });
		});
	} catch (error) {
		return hubErrorResponse(request, error);
	}
}

async function dispatch(
	input: {
		request: Request;
		path: string;
		pathAndQuery: string;
		body: string;
		peer: string;
		job: string;
	},
	storage: DurableObjectStorage,
	store: JobStore,
	env: TrackerHubEnv
) {
	const { request, path, body, peer, job } = input;
	const { method } = request;
	if (job === 'starts') return routeAgentControl(storage, env, { method, path, peer, body });
	if (job === 'backup') {
		const deps = backupDeps(storage, store, env);
		return deps
			? routeAdminBackup(deps, method, path, body)
			: trackerHubResponse(503, { error: 'backup binding missing' });
	}
	if (job === 'phone-replica')
		return TasksServerFactory(store, { peer, scoped: true }).phone(
			input,
			phoneContext(storage, store)
		);
	const adapters = workerAdapters(store, storage.sql);
	if (job === 'model-status') {
		const primary = typeof env.TRACKER_JOBS_NODE === 'string' ? env.TRACKER_JOBS_NODE : '';
		return routeModelStatus(
			{
				store: new ModelStatusSqlStore(storage),
				receipts: new ModelPolicyReceiptStore(storage),
				fence: adapters.models,
				onPublished: adapters.models.published,
				dbId: store.dbId,
				maxSeq: () => store.maxSeq(),
				now: Date.now,
				ingestNodes: [primary],
				macNode: primary
			},
			{ method, path, body, caller: { peer, admin: false, scoped: true } }
		);
	}
	const drafts = new OutgoingDraftJob({ sql: storage.sql, store, fence: adapters.reviews });
	if (path === OUTGOING_DRAFT_OWNER_PATH)
		return handleOwnerDraftRoute(drafts, {
			method,
			path,
			body,
			ownerVerified: peer === env.TRACKER_DRAFT_OWNER_NODE
		});
	return handleAgentDraftRoute(drafts, { method, path, body }, peer);
}

function phoneContext(storage: DurableObjectStorage, store: JobStore) {
	return {
		storage,
		dbId: store.dbId,
		hubNode: store.node,
		now: Date.now,
		fence: store.jobs
	};
}

async function appendPolicy(store: JobStore, state: DurableObjectState, response: Response) {
	if (response.status !== 200) return response;
	const policy = store.jobs.run('model-status', () =>
		modelStatusPullPolicy(new ModelStatusSqlStore(state.storage), Date.now())
	);
	if (!policy) return response;
	return trackerHubResponse(200, {
		...(await response.json<Extract<TrackerHubPayload, { ops: unknown }>>()),
		due_policy: policy
	});
}
