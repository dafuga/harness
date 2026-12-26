import { parseBody } from '../protocol/hubRoutes';
import { TrackerHubInputError } from '../protocol/TrackerHubInputError';
import { modelStatusJobName } from './modelStatusConstants';
import type {
	JobFenceAction,
	JobFenceOwner,
	JobFenceRequest,
	JobOwnerSwitchRequest,
	ModelStatusCaller,
	ModelStatusPublishInput,
	ModelStatusRouteDeps
} from './modelStatus.types';

const validFenceActions = new Set<string>(['acquire', 'renew', 'release', 'record']);
const validFenceOwners = new Set<string>(['mac', 'worker', 'off']);
const utf8Encoder = new TextEncoder();

export function modelStatusJson(status: number, payload: unknown): Response {
	const body = JSON.stringify(payload);
	return new Response(body, {
		status,
		headers: {
			'content-type': 'application/json',
			'cache-control': 'private, no-store',
			'x-content-type-options': 'nosniff',
			'content-length': String(utf8Encoder.encode(body).byteLength)
		}
	});
}

function requireNonEmptyString(value: unknown, field: string): string {
	if (typeof value !== 'string' || !value.trim()) {
		throw new TrackerHubInputError(400, `invalid ${field}`);
	}
	return value.trim();
}

function requireNonNegativeInt(value: unknown, field: string): number {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
		throw new TrackerHubInputError(400, `invalid ${field}`);
	}
	return value;
}

export function parseFenceRequest(body: string): JobFenceRequest {
	const raw = parseBody(body);
	if (!validFenceActions.has(String(raw.action))) {
		throw new TrackerHubInputError(400, 'invalid fence action');
	}
	return {
		job: requireNonEmptyString(raw.job, 'job'),
		action: raw.action as JobFenceAction,
		generation: requireNonNegativeInt(raw.generation, 'generation'),
		holder: requireNonEmptyString(raw.holder, 'holder'),
		operation: requireNonEmptyString(raw.operation, 'operation'),
		...(typeof raw.db_id === 'string' ? { db_id: raw.db_id } : {}),
		...(typeof raw.cursor === 'number' ? { cursor: raw.cursor } : {}),
		...(typeof raw.result === 'string' ? { result: raw.result } : {})
	};
}

export function parseOwnerSwitch(body: string): JobOwnerSwitchRequest {
	const raw = parseBody(body);
	if (!validFenceOwners.has(String(raw.owner))) {
		throw new TrackerHubInputError(400, 'invalid owner');
	}
	return {
		job: requireNonEmptyString(raw.job, 'job'),
		owner: raw.owner as JobFenceOwner,
		generation: requireNonNegativeInt(raw.generation, 'generation')
	};
}

function enforceMacFence(
	deps: ModelStatusRouteDeps,
	input: ModelStatusPublishInput,
	caller: ModelStatusCaller
): Response | undefined {
	if (deps.macNode && caller.peer !== deps.macNode) {
		return modelStatusJson(403, { error: 'caller is not the configured mac jobs node' });
	}
	if (input.generation === undefined || !input.holder) {
		return modelStatusJson(409, {
			error: 'mac publish requires active fence generation and holder'
		});
	}
	const reply = deps.fence.fence(
		{
			job: modelStatusJobName,
			action: 'record',
			generation: input.generation,
			holder: input.holder,
			operation: input.operation,
			result: 'published'
		},
		{ owner: 'mac', dbId: deps.dbId, maxSeq: deps.maxSeq() }
	);
	return reply.allowed
		? undefined
		: modelStatusJson(409, { error: reply.reason ?? 'fence rejected', fence: reply });
}

function ensureWorkerLease(
	deps: ModelStatusRouteDeps,
	input: ModelStatusPublishInput,
	holder: string
): Response | undefined {
	const state = deps.fence.stateOf(modelStatusJobName);
	if (state.holder && state.expiresAt > deps.now()) return undefined;
	const acquired = deps.fence.fence(
		{
			job: modelStatusJobName,
			action: 'acquire',
			generation: state.generation,
			holder,
			operation: `${input.operation}:acquire`
		},
		{ owner: 'worker', dbId: deps.dbId, maxSeq: deps.maxSeq() }
	);
	return acquired.allowed
		? undefined
		: modelStatusJson(409, { error: acquired.reason ?? 'fence rejected', fence: acquired });
}

function enforceWorkerFence(
	deps: ModelStatusRouteDeps,
	input: ModelStatusPublishInput
): Response | undefined {
	const state = deps.fence.stateOf(modelStatusJobName);
	if (state.owner !== 'worker') {
		return modelStatusJson(409, { error: `job owned by ${state.owner}`, fence: state });
	}
	if (input.generation !== undefined && input.generation !== state.generation) {
		return modelStatusJson(409, { error: 'stale generation', fence: state });
	}
	const holder = input.holder ?? 'cloudflare-worker';
	const acquireBlocked = ensureWorkerLease(deps, input, holder);
	if (acquireBlocked) return acquireBlocked;
	const current = deps.fence.stateOf(modelStatusJobName);
	const recorded = deps.fence.fence(
		{
			job: modelStatusJobName,
			action: 'record',
			generation: current.generation,
			holder: current.holder ?? holder,
			operation: input.operation,
			result: 'published'
		},
		{ owner: 'worker', dbId: deps.dbId, maxSeq: deps.maxSeq() }
	);
	return recorded.allowed
		? undefined
		: modelStatusJson(409, { error: recorded.reason ?? 'fence rejected', fence: recorded });
}

export function enforcePublishFence(
	deps: ModelStatusRouteDeps,
	input: ModelStatusPublishInput,
	caller: ModelStatusCaller
): Response | undefined {
	const state = deps.fence.stateOf(modelStatusJobName);
	if (state.owner === 'off') {
		return modelStatusJson(409, { error: 'job owned by off', fence: state });
	}
	const actorOwner =
		input.actor_owner ?? (input.holder && deps.macNode === caller.peer ? 'mac' : 'worker');
	return actorOwner === 'mac'
		? enforceMacFence(deps, input, caller)
		: enforceWorkerFence(deps, input);
}
