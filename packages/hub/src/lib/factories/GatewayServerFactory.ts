import type {
	AnswerHostReceipt,
	GatewayErrorCode,
	GatewayMethod,
	GatewayRateLimitInput,
	GatewayRequestInput,
	GatewayResult,
	GatewayState,
	GatewayTarget,
	RateLimitHostReceipt,
	RateLimitIntent,
	RoutedRequestIntent,
	ValidatedGatewayRequest
} from './GatewayServerFactory.types';

const ALLOWED_METHODS = new Set<string>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const API_PREFIX = '/api/';

function refuse<T>(
	state: GatewayState,
	code: GatewayErrorCode,
	message: string,
	retryAfterSeconds?: number
): GatewayResult<T> {
	return retryAfterSeconds !== undefined
		? { ok: false, state, code, message, retryAfterSeconds }
		: { ok: false, state, code, message };
}

function canDecodeSegments(pathname: string): boolean {
	try {
		pathname.split('/').forEach((segment) => decodeURIComponent(segment));
		return true;
	} catch {
		return false;
	}
}

function hasControlOrSpace(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code <= 32 || code === 127) return true;
	}
	return false;
}

/** Rejects non-/api/ paths, traversal, encoded slashes, control chars, and invalid escapes. */
export function hasUnsafeGatewayPath(pathname: string): boolean {
	const lower = pathname.toLowerCase();
	if (!pathname.startsWith(API_PREFIX) || hasControlOrSpace(pathname)) return true;
	if (pathname.includes('\\') || pathname.includes('..') || pathname.includes('://')) return true;
	if (lower.includes('%2e') || lower.includes('%2f') || lower.includes('%5c')) return true;
	return !canDecodeSegments(pathname);
}

function resolveTarget(pathname: string): GatewayTarget {
	const segment = pathname.slice(API_PREFIX.length).split('/')[0];
	if (segment === 'auth' || segment === 'remote' || segment === 'projects') return segment;
	return 'unknown';
}

/**
 * Validates method, path safety, actor, authorizedScope, and correlationId before any settings
 * read, rate-limit check, or downstream factory route.
 */
export function validateGatewayRequest(
	input: GatewayRequestInput
): GatewayResult<ValidatedGatewayRequest> {
	const actor = input.actor.trim();
	const scope = input.authorizedScope.trim();
	const correlationId = input.correlationId.trim();
	if (!actor || !scope || !correlationId) {
		return refuse('refused', 'UNAUTHORIZED', 'Actor, scope, or correlation id is missing.');
	}
	if (!ALLOWED_METHODS.has(input.method) || hasUnsafeGatewayPath(input.pathname)) {
		return refuse('refused', 'UNAUTHORIZED', 'Request method or path is not allowed.');
	}
	return {
		ok: true,
		state: 'checkingRateLimit',
		value: {
			method: input.method as GatewayMethod,
			pathname: input.pathname,
			actor,
			authorizedScope: scope,
			correlationId,
			target: resolveTarget(input.pathname)
		}
	};
}

function hasValidLimitNumbers(max: number, windowSec: number, count: number): boolean {
	return (
		Number.isSafeInteger(max) &&
		max >= 1 &&
		Number.isSafeInteger(windowSec) &&
		windowSec >= 1 &&
		Number.isSafeInteger(count) &&
		count >= 0
	);
}

/**
 * Decides allow, wait with retryAfterSeconds, or refuse (LIMIT_STORE_DOWN) using server settings
 * and the current hub_rate_limits record; never falls back to sample data.
 */
export function evaluateRateLimit(
	input: GatewayRateLimitInput
): GatewayResult<{ decision: 'allow'; rateLimitIntent: RateLimitIntent }> {
	const { validated, serverSettings, record } = input;
	if (!record?.available || !serverSettings) {
		return refuse('refused', 'LIMIT_STORE_DOWN', 'Rate-limit store is unavailable.');
	}
	const { maxRequests, windowSeconds } = serverSettings;
	const currentCount = record.currentCount ?? 0;
	if (!hasValidLimitNumbers(maxRequests, windowSeconds, currentCount)) {
		return refuse('refused', 'LIMIT_STORE_DOWN', 'Rate-limit record or settings are invalid.');
	}
	if (currentCount >= maxRequests) {
		const retry = record.retryAfterSeconds ?? windowSeconds;
		return refuse('rateLimited', 'RATE_LIMITED', 'Too many requests; wait and retry.', retry);
	}
	return {
		ok: true,
		state: 'checkingRateLimit',
		value: {
			decision: 'allow',
			rateLimitIntent: {
				table: 'hub_rate_limits',
				actor: validated.actor,
				authorizedScope: validated.authorizedScope,
				correlationId: validated.correlationId,
				pathname: validated.pathname,
				nextCount: currentCount + 1,
				maxRequests,
				windowSeconds
			}
		}
	};
}

function matchesRateReceipt(
	intent: Pick<RateLimitIntent, 'table' | 'actor' | 'authorizedScope' | 'correlationId'>,
	receipt: RateLimitHostReceipt
): boolean {
	return (
		receipt.trusted === true &&
		receipt.confirmed === true &&
		receipt.table === intent.table &&
		receipt.actor === intent.actor &&
		receipt.authorizedScope === intent.authorizedScope &&
		receipt.correlationId === intent.correlationId
	);
}

/** Requires a matching trusted host receipt before treating the rate-limit check as confirmed. */
export function confirmRateLimitReceipt(
	intent: Pick<RateLimitIntent, 'table' | 'actor' | 'authorizedScope' | 'correlationId'>,
	receipt: RateLimitHostReceipt | null | undefined
): GatewayResult<{ rateLimitConfirmed: true }> {
	if (!receipt || !matchesRateReceipt(intent, receipt)) {
		return refuse('refused', 'HOST_RECEIPT_MISSING', 'Rate-limit host receipt is missing.');
	}
	return { ok: true, state: 'checkingRateLimit', value: { rateLimitConfirmed: true } };
}

/** Emits a scoped typed routing intent only after the rate-limit receipt is confirmed. */
export function routeGatewayRequest(
	validated: ValidatedGatewayRequest,
	rateLimitConfirmed: boolean
): GatewayResult<RoutedRequestIntent> {
	if (rateLimitConfirmed !== true) {
		return refuse('refused', 'HOST_RECEIPT_MISSING', 'Rate-limit check was not confirmed.');
	}
	return {
		ok: true,
		state: 'routed',
		value: {
			kind: 'routedRequestIntent',
			route: '/api/[...path]',
			pathname: validated.pathname,
			method: validated.method,
			target: validated.target,
			actor: validated.actor,
			authorizedScope: validated.authorizedScope,
			correlationId: validated.correlationId
		}
	};
}

function isValidStatus(status: unknown): status is number {
	return (
		typeof status === 'number' && Number.isSafeInteger(status) && status >= 100 && status < 600
	);
}

/** Requires a matching trusted downstream answer receipt before reporting success; leaks no secrets. */
export function confirmAnswerReceipt(
	intent: RoutedRequestIntent,
	receipt: AnswerHostReceipt | null | undefined
): GatewayResult<{ correlationId: string; target: GatewayTarget; status: number }> {
	const matches =
		receipt?.trusted === true &&
		receipt.correlationId === intent.correlationId &&
		receipt.target === intent.target &&
		receipt.authorizedScope === intent.authorizedScope;
	if (!receipt || !matches || !isValidStatus(receipt.status)) {
		return refuse('refused', 'HOST_RECEIPT_MISSING', 'Downstream answer host receipt is missing.');
	}
	return {
		ok: true,
		state: 'answered',
		value: { correlationId: receipt.correlationId, target: receipt.target, status: receipt.status }
	};
}
