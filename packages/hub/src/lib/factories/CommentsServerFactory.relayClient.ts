import { z } from 'zod';
import {
	COMMENT_TASKS_OWNER_PATH,
	failRelay,
	verifyCommentTaskReceipt
} from './CommentsServerFactory.relay';
import type {
	CommentsGatewayConfig,
	CommentsRelayDeps,
	CommentsRelayOutcome,
	CommentTaskRelayPayload,
	ExpectedCommentReceipt
} from './CommentsServerFactory.relay.types';

const NODE_NAME = /^[a-z0-9][a-z0-9.-]{0,79}$/;
const FORWARD_REFUSAL_STATUSES = new Set([400, 401, 403, 404, 409]);
const encoder = new TextEncoder();

const cleanOrigin = z.url({ protocol: /^https$/ }).refine((value) => {
	const url = new URL(value);
	return !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
});
const accessValue = z
	.string()
	.min(1)
	.max(4096)
	.regex(/^[\x21-\x7e]+$/);
const gatewaySchema = z.strictObject({
	origin: cleanOrigin,
	node: z.string().regex(NODE_NAME),
	key: z.string().min(32).max(4096),
	access: z.object({ id: accessValue, secret: accessValue }).optional()
});

/** Parse the strict JSON configuration for the Tracker hub comments owner gateway. */
export function commentsGateway(input: unknown): CommentsGatewayConfig | null {
	if (typeof input !== 'string') return null;
	try {
		return gatewaySchema.safeParse(JSON.parse(input)).data ?? null;
	} catch {
		return null;
	}
}

/** Signs and sends an owner-scoped request to the Tracker hub using TrackerHMAC. */
export async function signedCommentsFetch(
	method: 'GET' | 'POST',
	pathAndQuery: string,
	body: string,
	deps: CommentsRelayDeps
): Promise<Response> {
	const binding = deps.gateway!;
	const digest = toHex(await crypto.subtle.digest('SHA-256', encoder.encode(body)));
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(binding.key),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const message = `${method}\n${pathAndQuery}\n${deps.now}\n${digest}`;
	const sig = toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
	return deps.fetcher(new URL(pathAndQuery, binding.origin), {
		method,
		...(method === 'POST' ? { body } : {}),
		headers: {
			authorization: `TrackerHMAC ts=${deps.now},sig=${sig}`,
			'x-tracker-node': binding.node,
			accept: 'application/json',
			...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
			...(binding.access
				? {
						'CF-Access-Client-Id': binding.access.id,
						'CF-Access-Client-Secret': binding.access.secret
					}
				: {})
		},
		redirect: 'error',
		signal: AbortSignal.timeout(18_000)
	});
}

/** Dispatches a single idempotent task-intake POST to the signed Tracker owner route. */
export async function dispatchCommentTaskRelay(
	payload: CommentTaskRelayPayload,
	deps: CommentsRelayDeps
): Promise<CommentsRelayOutcome> {
	if (!deps.gateway) {
		return failRelay('TRACKER_UNAVAILABLE', 'Tracker comments gateway is not configured.', 503);
	}
	try {
		const res = await signedCommentsFetch(
			'POST',
			COMMENT_TASKS_OWNER_PATH,
			JSON.stringify(payload),
			deps
		);
		return await readRelayResponse(res, payload, 'RELAY_UNCONFIRMED');
	} catch {
		return failRelay('RELAY_UNCONFIRMED', 'Tracker response could not be confirmed.', 503);
	}
}

/** Fetches verified task receipt progression for readback via signed GET. */
export async function readCommentTaskRelay(
	expected: ExpectedCommentReceipt,
	deps: CommentsRelayDeps
): Promise<CommentsRelayOutcome> {
	if (!deps.gateway) {
		return failRelay('TRACKER_UNAVAILABLE', 'Tracker comments gateway is not configured.', 503);
	}
	const query = new URLSearchParams({
		projectId: expected.projectId,
		idempotencyKey: expected.idempotencyKey
	});
	try {
		const res = await signedCommentsFetch('GET', `${COMMENT_TASKS_OWNER_PATH}?${query}`, '', deps);
		return await readRelayResponse(res, expected, 'TRACKER_UNAVAILABLE');
	} catch {
		return failRelay('TRACKER_UNAVAILABLE', 'Could not read Tracker comment receipt.', 503);
	}
}

async function readRelayResponse(
	res: Response,
	expected: ExpectedCommentReceipt,
	transportCode: 'RELAY_UNCONFIRMED' | 'TRACKER_UNAVAILABLE'
): Promise<CommentsRelayOutcome> {
	if (res.status !== 200 && res.status !== 202) {
		await res.body?.cancel();
		return FORWARD_REFUSAL_STATUSES.has(res.status)
			? failRelay('RELAY_REFUSED', 'Tracker rejected the comment task request.', res.status)
			: failRelay(transportCode, 'Tracker could not confirm the comment task request.', 503);
	}
	const json: unknown = await res.json().catch(() => null);
	return verifyCommentTaskReceipt(json, expected);
}

const toHex = (buffer: ArrayBuffer) =>
	[...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
