import { timingSafeEqual } from 'node:crypto';
import {
	modelStatusEfforts,
	modelStatusJobName,
	modelStatusPullPolicy,
	resolveModelRoute,
	routeModelStatus,
	validateRouteQuery,
	type ModelRouteDecision,
	type ModelStatusCaller,
	type ModelStatusRecord,
	type ModelStatusTaskType
} from '../../../../tracker-hub/src/lib/projects-sessions/model-status';
import { secretFingerprint } from '../../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import { TrackerHubInputError } from '../../../../tracker-hub/src/lib/projects-sessions/protocol/TrackerHubInputError';
import { signedComputer } from './signedComputer';
import type {
	ExpectedModelPolicyDelivery,
	ModelPolicyReceipt,
	ModelPolicyReceiptCheck,
	ModelRouteOutcome,
	ModelsServeInput,
	ModelsServerDeps
} from './ModelsServerFactory.types';

export type {
	ExpectedModelPolicyDelivery,
	ModelPolicyReceipt,
	ModelPolicyReceiptCheck,
	ModelPolicyReceiptStatus,
	ModelRouteOutcome,
	ModelsServeInput,
	ModelsServerDeps
} from './ModelsServerFactory.types';

const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const RECEIPT_PATH = '/sync/model-status/receipt';
const EFFORTS = new Set<string>(modelStatusEfforts);
const ROUTES = new Set([
	'GET /sync/model-status',
	'POST /sync/model-status',
	'POST /sync/model-status/route',
	'POST /sync/job-fence',
	'POST /admin/job-owner'
]);

const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: HEADERS });
const excludedModels = (a: readonly string[], b?: readonly string[]) =>
	new Set([...a, ...(b ?? [])].map((m) => m.trim().toLowerCase()).filter(Boolean));
const routeTaskType = (q: { task_type?: ModelStatusTaskType; live_deploy?: boolean }) =>
	q.task_type ?? (q.live_deploy ? 'deploy' : 'default');
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const validGen = (v: unknown) =>
	v === undefined || (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0);
const failReceipt = (status: 400 | 401 | 409, error: string): ModelPolicyReceiptCheck => ({
	ok: false,
	state: 'unconfirmed',
	status,
	error,
	verified: false
});
const secureEqual = (a: string, b: string) =>
	Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function isReceiptShape(r: ModelPolicyReceipt): boolean {
	const okStatus = r.status === 'applied' || r.status === 'rejected' || r.status === 'unconfirmed';
	return (
		Number.isSafeInteger(r.version) &&
		r.version > 0 &&
		nonEmpty(r.hash) &&
		nonEmpty(r.operation) &&
		nonEmpty(r.node) &&
		nonEmpty(r.authorization) &&
		validGen(r.generation) &&
		okStatus
	);
}

function receiptIdentityErr(r: ModelPolicyReceipt, exp: ExpectedModelPolicyDelivery) {
	if (
		r.version !== exp.version ||
		r.hash !== exp.hash ||
		r.operation !== exp.operation ||
		r.node !== exp.node
	) {
		return failReceipt(409, 'policy receipt identity mismatch');
	}
	if (exp.generation !== undefined && r.generation !== exp.generation) {
		return failReceipt(409, 'stale fence generation');
	}
	return undefined;
}

const receiptBody = (r: ModelPolicyReceipt) =>
	JSON.stringify({
		version: r.version,
		hash: r.hash,
		operation: r.operation,
		node: r.node,
		...(r.generation !== undefined ? { generation: r.generation } : {}),
		status: r.status
	});

function parseSpec(spec: string): { model: string; effort: ModelRouteDecision['effort'] } {
	const colon = spec.lastIndexOf(':');
	const candidate = colon > 0 ? spec.slice(colon + 1).toLowerCase() : '';
	return EFFORTS.has(candidate)
		? { model: spec.slice(0, colon), effort: candidate as ModelRouteDecision['effort'] }
		: { model: spec, effort: 'medium' };
}

function pickFallback(record: ModelStatusRecord, taskType: ModelStatusTaskType, skip: Set<string>) {
	const fromRoutes = (record.routing?.taskRoutes?.[taskType] ?? []).map((s) => ({
		...parseSpec(s),
		reason: `fallback taskRoutes.${taskType} (primary out of quota)`
	}));
	const fromLadder = (record.routing?.ladder ?? []).map((e) => ({
		model: e.model,
		effort: e.effort ?? ('medium' as const),
		reason: `fallback ladder.${e.id} (primary out of quota)`
	}));
	return [...fromRoutes, ...fromLadder].find((c) => !skip.has(c.model.toLowerCase()));
}

function withHeaders(response: Response): Response {
	const headers = new Headers(response.headers);
	for (const [k, v] of Object.entries(HEADERS)) headers.set(k, v);
	return new Response(response.body, { status: response.status, headers });
}

/** Server adapter around tracker-hub model-status validation, routing, fencing, and receipts. */
export class ModelsServerFactory {
	constructor(private readonly deps: ModelsServerDeps) {}

	async serve(input: ModelsServeInput): Promise<Response> {
		const url = new URL(input.request.url);
		const key = `${input.request.method} ${url.pathname}`;
		if (!ROUTES.has(key)) return reply({ error: 'not-found' }, 404);
		const caller = await this.authenticate(input, url, key === 'POST /admin/job-owner');
		if (!caller) return reply({ error: 'unauthorized' }, 401);
		try {
			const { method } = input.request;
			const res = routeModelStatus(this.deps, {
				method,
				path: url.pathname,
				body: input.body,
				caller
			});
			return res ? withHeaders(res) : reply({ error: 'not-found' }, 404);
		} catch (err) {
			return err instanceof TrackerHubInputError
				? reply({ error: err.message }, err.status)
				: reply({ error: 'model-status-unavailable' }, 503);
		}
	}

	private async authenticate(
		input: ModelsServeInput,
		url: URL,
		adminOnly: boolean
	): Promise<ModelStatusCaller | null> {
		const header = input.request.headers.get('authorization') ?? '';
		if (adminOnly) {
			const expected = this.deps.adminToken?.trim();
			if (!expected || !secureEqual(header, `Bearer ${expected}`)) return null;
			return this.deps.isRevoked(await secretFingerprint(expected))
				? null
				: { peer: input.peer, admin: true, scoped: false };
		}
		const req = {
			method: input.request.method,
			pathAndQuery: `${url.pathname}${url.search}`,
			body: input.body
		};
		const signed = header || undefined;
		const computer = await signedComputer(this.deps, input.peer, req, signed, this.deps.now());
		// As the live path: the shared key is refused, only a computer's own key is let in.
		return computer?.scoped ? { peer: input.peer, admin: false, scoped: true } : null;
	}

	route(rawQuery: Record<string, unknown>, exhausted: readonly string[] = []): ModelRouteOutcome {
		let query;
		try {
			query = validateRouteQuery(rawQuery);
		} catch (err) {
			const error = err instanceof TrackerHubInputError ? err.message : 'invalid route query';
			return { ok: false, status: 400, error };
		}
		const current = this.deps.store.current();
		if (!current) return { ok: false, status: 404, error: 'model-status table not initialized' };
		const skip = excludedModels(exhausted, current.routing?.exhaustedModels);
		const primary = resolveModelRoute(current, query);
		if (primary && !skip.has(primary.model.toLowerCase()))
			return { ok: true, decision: primary, fallback: false, exhausted };
		const next = pickFallback(current, routeTaskType(query), skip);
		if (!next) return { ok: false, status: 503, error: 'no-eligible-model-with-quota', exhausted };
		const { version, set_at, hash } = current;
		return { ok: true, decision: { ...next, version, set_at, hash }, fallback: true, exhausted };
	}

	pullPolicy() {
		return modelStatusPullPolicy(this.deps.store, this.deps.now());
	}

	fenceState() {
		return this.deps.fence.stateOf(modelStatusJobName);
	}

	async verifyPolicyReceipt(
		receipt: ModelPolicyReceipt | null | undefined,
		expected: ExpectedModelPolicyDelivery
	): Promise<ModelPolicyReceiptCheck> {
		if (!receipt || !isReceiptShape(receipt)) {
			return failReceipt(400, 'missing or malformed policy delivery receipt');
		}
		const req = { method: 'POST', pathAndQuery: RECEIPT_PATH, body: receiptBody(receipt) };
		const { authorization, node } = receipt;
		const computer = await signedComputer(this.deps, node, req, authorization, this.deps.now());
		if (!computer?.scoped) return failReceipt(401, 'invalid policy receipt signature');
		const err = receiptIdentityErr(receipt, expected);
		if (err) return err;
		const { version, hash } = expected;
		return { ok: true, state: receipt.status, status: 200, version, hash, verified: true };
	}
}
