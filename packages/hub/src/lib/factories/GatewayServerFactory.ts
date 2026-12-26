import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import type {
	AnswerHostReceipt,
	GatewayErrorCode,
	GatewayMethod,
	GatewayRateLimitInput,
	GatewayRateLimitOutcome,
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
const confirmRateLimit = confirmReceipt({ outcomes: ['verified'] });
const confirmAnswer = confirmReceipt({ outcomes: ['answered'] });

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
	return segment === 'auth' || segment === 'remote' || segment === 'projects' ? segment : 'unknown';
}

/** Validates method, path safety, actor, scope, and correlationId before any store read or route. */
export function validateGatewayRequest(
	input: GatewayRequestInput
): GatewayResult<ValidatedGatewayRequest> {
	const actor = input.actor.trim();
	const authorizedScope = input.authorizedScope.trim();
	const correlationId = input.correlationId.trim();
	if (!actor || !authorizedScope || !correlationId) {
		return refuse('refused', 'UNAUTHORIZED', 'Actor, scope, or correlation id is missing.');
	}
	if (!ALLOWED_METHODS.has(input.method) || hasUnsafeGatewayPath(input.pathname)) {
		return refuse('refused', 'UNAUTHORIZED', 'Request method or path is not allowed.');
	}
	const method = input.method as GatewayMethod;
	const target = resolveTarget(input.pathname);
	return {
		ok: true,
		state: 'checkingRateLimit',
		value: { method, pathname: input.pathname, actor, authorizedScope, correlationId, target }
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

/** Decides allow, wait with retryAfterSeconds, or LIMIT_STORE_DOWN; never uses sample fallback. */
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
	const { actor, authorizedScope, correlationId, pathname } = validated;
	const rateLimitIntent: RateLimitIntent = {
		table: 'hub_rate_limits',
		actor,
		authorizedScope,
		correlationId,
		pathname,
		nextCount: currentCount + 1,
		maxRequests,
		windowSeconds
	};
	return { ok: true, state: 'checkingRateLimit', value: { decision: 'allow', rateLimitIntent } };
}

/** Requires a matching trusted host receipt before treating a rate-limit check as confirmed. */
export function confirmRateLimitReceipt(
	intent: Pick<RateLimitIntent, 'table' | 'actor' | 'authorizedScope' | 'correlationId'>,
	receipt: RateLimitHostReceipt | null | undefined
): GatewayResult<{ rateLimitConfirmed: true }> {
	const result = confirmRateLimit(receipt, {
		parse: (value) =>
			value && typeof value === 'object' ? (value as RateLimitHostReceipt) : undefined,
		match: (item) =>
			item.trusted === true &&
			item.confirmed === true &&
			item.table === intent.table &&
			item.actor === intent.actor &&
			item.authorizedScope === intent.authorizedScope &&
			item.correlationId === intent.correlationId
				? 'verified'
				: undefined
	});
	if (!result.confirmed)
		return refuse('refused', 'HOST_RECEIPT_MISSING', 'Rate-limit host receipt is missing.');
	return { ok: true, state: 'checkingRateLimit', value: { rateLimitConfirmed: true } };
}

/**
 * Emits a routed intent from an explicit rate-limit outcome: verifies a real receipt when limited,
 * records skipped honestly when unconfigured, and refuses rate-limited or unavailable outcomes.
 */
export function routeGatewayRequest(
	validated: ValidatedGatewayRequest,
	outcome: GatewayRateLimitOutcome
): GatewayResult<RoutedRequestIntent> {
	if (outcome.status === 'rate-limited') {
		return refuse('rateLimited', 'RATE_LIMITED', 'Too many requests.', outcome.retryAfterSeconds);
	}
	if (outcome.status === 'unavailable') {
		return refuse('refused', 'LIMIT_STORE_DOWN', 'Rate-limit store is unavailable.');
	}
	const { actor, authorizedScope, correlationId, pathname, method, target } = validated;
	if (outcome.status === 'verified') {
		const intent = { table: 'hub_rate_limits' as const, actor, authorizedScope, correlationId };
		const confirmed = confirmRateLimitReceipt(intent, outcome.receipt);
		if (!confirmed.ok) return confirmed;
	}
	return {
		ok: true,
		state: 'routed',
		value: {
			kind: 'routedRequestIntent',
			route: '/api/[...path]',
			pathname,
			method,
			target,
			actor,
			authorizedScope,
			correlationId,
			rateLimitStatus: outcome.status
		}
	};
}

function isValidStatus(status: unknown): status is number {
	return (
		typeof status === 'number' && Number.isSafeInteger(status) && status >= 100 && status < 600
	);
}

/** Requires a matching trusted downstream answer receipt before reporting success. */
export function confirmAnswerReceipt(
	intent: RoutedRequestIntent,
	receipt: AnswerHostReceipt | null | undefined
): GatewayResult<{ correlationId: string; target: GatewayTarget; status: number }> {
	const result = confirmAnswer(receipt, {
		parse: (value) =>
			value && typeof value === 'object' ? (value as AnswerHostReceipt) : undefined,
		match: (item) =>
			item.trusted === true &&
			item.correlationId === intent.correlationId &&
			item.target === intent.target &&
			item.authorizedScope === intent.authorizedScope &&
			isValidStatus(item.status)
				? 'answered'
				: undefined
	});
	if (!result.confirmed) {
		return refuse('refused', 'HOST_RECEIPT_MISSING', 'Downstream answer host receipt is missing.');
	}
	const { correlationId, target, status } = result.receipt;
	return { ok: true, state: 'answered', value: { correlationId, target, status } };
}
