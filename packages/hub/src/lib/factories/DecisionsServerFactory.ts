import { routeChiefSync } from '../../../../tracker-hub/src/lib/projects-sessions/chief/chiefRoutes';
import { validateWebhookUrl } from '../../../../tracker-hub/src/lib/projects-sessions/chief/chiefWebhookSender';
import { TrackerHubInputError } from '../../../../tracker-hub/src/lib/projects-sessions/protocol/TrackerHubInputError';
import { signedComputer } from './signedComputer';
import type {
	DecisionDeliveryReceipt,
	DecisionReceiptCheck,
	DecisionsServeInput,
	DecisionsServerDeps,
	ExpectedDecisionDelivery
} from './DecisionsServerFactory.types';

export type {
	DecisionDeliveryReceipt,
	DecisionDeliveryStatus,
	DecisionReceiptCheck,
	DecisionsServeInput,
	DecisionsServerDeps,
	ExpectedDecisionDelivery
} from './DecisionsServerFactory.types';

const HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const RECEIPT_PATH = '/sync/chief/receipt';
const ALLOWED_ROUTES = new Set([
	'GET /sync/chief/pickup',
	'POST /sync/chief/ack',
	'GET /sync/chief/status',
	'POST /sync/chief/pause',
	'POST /sync/chief/resume',
	'POST /sync/chief/tick'
]);

const jsonReply = (data: unknown, status = 200) =>
	Response.json(data, { status, headers: HEADERS });
const isNonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const failReceipt = (status: 400 | 401 | 409, error: string): DecisionReceiptCheck => ({
	ok: false,
	state: 'held',
	status,
	error,
	verified: false
});

function isReceiptShape(r: DecisionDeliveryReceipt): boolean {
	const okStatus = r.status === 'sent' || r.status === 'failed' || r.status === 'unconfirmed';
	const okGen = Number.isSafeInteger(r.generation) && r.generation >= 0;
	const okUrl = r.webhookUrl === undefined || typeof r.webhookUrl === 'string';
	return (
		okUrl &&
		isNonEmpty(r.idempotencyKey) &&
		isNonEmpty(r.node) &&
		isNonEmpty(r.authorization) &&
		okGen &&
		okStatus
	);
}

function validateAckBody(raw: string): string | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return 'invalid JSON body';
	}
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 'invalid ack payload';
	const ids = (parsed as Record<string, unknown>).ids;
	if (!Array.isArray(ids) || ids.length === 0) return 'expected non-empty ids string array';
	const seen = new Set<string>();
	for (const id of ids) {
		if (!isNonEmpty(id) || seen.has(id)) return 'malformed or duplicate ack id';
		seen.add(id);
	}
	return undefined;
}

function isValidWebhook(url: string | undefined): boolean {
	if (url === undefined) return true;
	try {
		validateWebhookUrl(url, true);
		return true;
	} catch {
		return false;
	}
}

/** Compare a receipt whose signature already passed. Only a "sent" receipt is a delivery. */
function compareDecisionReceipt(
	receipt: DecisionDeliveryReceipt,
	expected: ExpectedDecisionDelivery
): DecisionReceiptCheck {
	if (!isValidWebhook(receipt.webhookUrl)) return failReceipt(400, 'invalid webhook URL');
	if (receipt.idempotencyKey !== expected.rowId || receipt.node !== expected.node) {
		return failReceipt(409, 'receipt identity mismatch');
	}
	if (receipt.generation !== expected.generation) return failReceipt(409, 'stale fence generation');
	const { rowId, generation } = expected;
	const state = receipt.status;
	return { ok: state === 'sent', state, status: 200, rowId, generation, verified: true };
}

function receiptCanonicalBody(r: DecisionDeliveryReceipt): string {
	const webhook = r.webhookUrl !== undefined ? { webhookUrl: r.webhookUrl } : {};
	return JSON.stringify({
		idempotencyKey: r.idempotencyKey,
		node: r.node,
		generation: r.generation,
		status: r.status,
		...webhook
	});
}

function withSecurityHeaders(response: Response): Response {
	const headers = new Headers(response.headers);
	for (const [key, value] of Object.entries(HEADERS)) headers.set(key, value);
	return new Response(response.body, { status: response.status, headers });
}

/** Server adapter around tracker-hub Chief alerts, inbox/outbox routing, and signed receipts. */
export class DecisionsServerFactory {
	readonly #deps: DecisionsServerDeps;
	readonly #allowed: ReadonlySet<string>;
	readonly #now: () => number;

	constructor(deps: DecisionsServerDeps) {
		this.#deps = deps;
		this.#allowed = new Set(deps.allowedPeers);
		this.#now = deps.now ?? Date.now;
	}

	async serve(input: DecisionsServeInput): Promise<Response> {
		const url = new URL(input.request.url);
		const routeKey = `${input.request.method} ${url.pathname}`;
		if (!ALLOWED_ROUTES.has(routeKey)) return jsonReply({ error: 'not-found' }, 404);
		if (!this.#allowed.has(input.peer)) return jsonReply({ error: 'forbidden' }, 403);
		const req = {
			method: input.request.method,
			pathAndQuery: `${url.pathname}${url.search}`,
			body: input.body
		};
		const header = input.request.headers.get('authorization') ?? undefined;
		const computer = await signedComputer(this.#deps, input.peer, req, header, this.#now());
		if (!computer) return jsonReply({ error: 'unauthorized' }, 401);
		if (routeKey === 'POST /sync/chief/ack') {
			const ackError = validateAckBody(input.body);
			if (ackError) return jsonReply({ error: ackError }, 400);
		}
		const response = await this.dispatch(input, url);
		// The key can be cancelled while the answer is on its way, so it is asked again.
		return this.#deps.isRevoked(computer.key)
			? jsonReply({ error: 'unauthorized' }, 401)
			: response;
	}

	private async dispatch(input: DecisionsServeInput, url: URL): Promise<Response> {
		try {
			const res = await routeChiefSync({
				chief: this.#deps.chief,
				method: input.request.method,
				path: url.pathname,
				query: url.searchParams,
				body: input.body,
				peer: input.peer
			});
			if (!res) return jsonReply({ error: 'not-found' }, 404);
			if (input.request.method === 'POST' && url.pathname === '/sync/chief/tick') {
				const data = (await res.json()) as { ran?: boolean; generation?: number };
				const status = this.#deps.chief.status();
				const held = data.ran === false || status.paused || status.owner !== 'worker';
				return jsonReply({ ...data, held, owner: status.owner, paused: status.paused }, 200);
			}
			return withSecurityHeaders(res);
		} catch (error) {
			return error instanceof TrackerHubInputError
				? jsonReply({ error: error.message }, error.status)
				: jsonReply({ error: 'chief-unavailable', held: true }, 503);
		}
	}

	async verifyDeliveryReceipt(
		receipt: DecisionDeliveryReceipt | null | undefined,
		expected: ExpectedDecisionDelivery
	): Promise<DecisionReceiptCheck> {
		if (!receipt || !isReceiptShape(receipt)) {
			return failReceipt(400, 'missing or malformed delivery receipt');
		}
		// The signature comes before every field: an unsigned receipt learns nothing.
		const req = { method: 'POST', pathAndQuery: RECEIPT_PATH, body: receiptCanonicalBody(receipt) };
		const { authorization, node } = receipt;
		const computer = await signedComputer(this.#deps, node, req, authorization, this.#now());
		// The shared key does not say which computer signed, so only a computer's own key counts.
		if (!computer?.scoped) return failReceipt(401, 'invalid receipt signature');
		return compareDecisionReceipt(receipt, expected);
	}
}
