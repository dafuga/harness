// @harness-uid u_ruaztk6e5y
import type {
	HubRateLimitContext,
	HubRateLimitDecision,
	HubRateLimitInput
} from './hubRateLimit.types';
import { hubHttp } from '../../../utils/networking-security/hub-http/hubHttp';

const limits: Record<string, number> = {
	'/api/auth/challenge': 10,
	'/api/auth/google': 20,
	'/api/auth/email/start': 5,
	'/api/auth/email/verify': 10,
	'/api/auth/native/start': 10,
	'/api/auth/native/poll': 60,
	'/api/auth/native/approve': 10,
	'/api/auth/native/refuse': 10,
	'/api/auth/native/request': 10,
	'/api/auth/native/return': 10,
	'/api/auth/native/devices': 10,
	'/api/account/devices': 10,
	'/api/auth/native/exchange': 10,
	'/api/remote/hosts': 10,
	'/api/remote/browsers': 10
};

function limitedResponse(): Response {
	const response = hubHttp({ error: 'rate-limited' }, 429);
	response.headers.set('Retry-After', '60');
	return response;
}

async function hashLimitKey(secret: string, ip: string, path: string): Promise<string> {
	const bytes = new TextEncoder();
	const key = await crypto.subtle.importKey(
		'raw',
		bytes.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const digest = await crypto.subtle.sign('HMAC', key, bytes.encode(ip + ':' + path));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function incrementLimit(
	db: D1Database,
	identity: string,
	now: number
): Promise<{ count: number } | null> {
	return db
		.prepare(
			`INSERT INTO hub_rate_limits (id,count,expires_at) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN expires_at<=? THEN 1 ELSE count+1 END, expires_at=CASE WHEN expires_at<=? THEN ? ELSE expires_at END RETURNING count`
		)
		.bind(identity, now + 60000, now, now, now + 60000)
		.first<{ count: number }>();
}

function precheckRateLimit(
	input: HubRateLimitInput
): { limit: number; path: string; db: D1Database; secret: string } | HubRateLimitDecision {
	const path = new URL(input.request.url).pathname;
	const limit = limits[path];
	if (input.request.method !== 'POST') return { status: 'skipped', reason: 'non-post' };
	if (!limit) return { status: 'skipped', reason: 'unlisted-route' };
	if (!input.db) return { status: 'unavailable', reason: 'missing-store' };
	if (!input.secret) return { status: 'unavailable', reason: 'missing-secret' };
	return { limit, path, db: input.db, secret: input.secret };
}

/**
 * Evaluates configured rate limits with an explicit outcome: skipped when no limit applies,
 * verified with a host receipt only after D1 confirms count <= limit, rate-limited when over
 * limit or no row returns, or unavailable when a required store/secret is missing or fails.
 */
export async function checkHubRateLimit(
	input: HubRateLimitInput,
	context: HubRateLimitContext
): Promise<HubRateLimitDecision> {
	const checked = precheckRateLimit(input);
	if ('status' in checked) return checked;
	let result: { count: number } | null;
	try {
		const identity = await hashLimitKey(checked.secret, input.ip ?? 'local', checked.path);
		result = await incrementLimit(checked.db, identity, input.now ?? Date.now());
	} catch {
		return { status: 'unavailable', reason: 'store-error' };
	}
	if (!result || result.count > checked.limit) {
		return {
			status: 'rate-limited',
			count: result?.count ?? null,
			limit: checked.limit,
			retryAfterSeconds: 60,
			response: limitedResponse()
		};
	}
	return {
		status: 'verified',
		count: result.count,
		limit: checked.limit,
		windowSeconds: 60,
		receipt: {
			trusted: true,
			confirmed: true,
			table: 'hub_rate_limits',
			actor: context.actor,
			authorizedScope: context.authorizedScope,
			correlationId: context.correlationId
		}
	};
}

/** Cloudflare supplies the IP; tests/local runs use an isolated default key. No IP is stored. */
export async function hubRateLimit(input: HubRateLimitInput): Promise<Response | null> {
	const path = new URL(input.request.url).pathname;
	const limit = limits[path];
	if (input.request.method !== 'POST' || !limit || !input.db || !input.secret) return null;
	const identity = await hashLimitKey(input.secret, input.ip ?? 'local', path);
	const result = await incrementLimit(input.db, identity, input.now ?? Date.now());
	if (!result || result.count > limit) return limitedResponse();
	return null;
}
