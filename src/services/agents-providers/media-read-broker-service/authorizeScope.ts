// @harness-uid u_ah7fyfvdd3
import {
	MEDIA_READ_CONTRACT_VERSION,
	type MediaReadFailure,
	type MediaReadFailureCode,
	type MediaReadGrant,
	type MediaReadOperation,
	type MediaReadProvenance,
	type MediaReadProvider,
	type MediaReadScope
} from '../../../core/agents-providers/mediaReadContracts.types';

const OPERATION_PROVIDER: Record<MediaReadOperation, MediaReadProvider> = {
	'x.feed.read': 'x',
	'youtube.recommendations.list': 'youtube',
	'youtube.captions.get': 'youtube'
};

export function scopeKey(scope: MediaReadScope): string {
	return [scope.appId, scope.userId, scope.accountId, scope.provider, scope.operation].join(
		'\u001f'
	);
}

export function buildProvenance(input: {
	scope: MediaReadScope;
	mode: 'mock' | 'live';
	source: 'cache' | 'origin';
	nowMs: number;
	ttlMs?: number;
}): MediaReadProvenance {
	const ttlMs = input.ttlMs ?? 0;
	return {
		provider: input.scope.provider,
		operation: input.scope.operation,
		mode: input.mode,
		source: input.source,
		fetchedAt: new Date(input.nowMs).toISOString(),
		freshUntil: new Date(input.nowMs + ttlMs).toISOString(),
		contractVersion: MEDIA_READ_CONTRACT_VERSION
	};
}

export function failureResult(
	scope: MediaReadScope,
	mode: 'mock' | 'live',
	nowMs: number,
	detail: { code: MediaReadFailureCode; message: string; retryable: boolean; retryAfterMs?: number }
): MediaReadFailure {
	return {
		status: 'error',
		...detail,
		provenance: buildProvenance({ scope, mode, source: 'origin', nowMs })
	};
}

function isValidIdentity(scope: MediaReadScope, expectedOp: MediaReadOperation): boolean {
	return (
		Boolean(scope.appId?.trim()) &&
		Boolean(scope.userId?.trim()) &&
		Boolean(scope.accountId?.trim()) &&
		scope.operation === expectedOp &&
		OPERATION_PROVIDER[expectedOp] === scope.provider
	);
}

function isGrantInactive(grant: MediaReadGrant, nowMs: number): boolean {
	return (
		Boolean(grant.revokedAt) || (Boolean(grant.expiresAt) && Date.parse(grant.expiresAt!) <= nowMs)
	);
}

export function authorizeScope(input: {
	scope: MediaReadScope;
	expectedOp: MediaReadOperation;
	nowMs: number;
	mode: 'mock' | 'live';
	grants: ReadonlyMap<string, MediaReadGrant>;
	isAccountOwnedByUser: (userId: string, accountId: string, provider: MediaReadProvider) => boolean;
}): MediaReadFailure | undefined {
	const { scope, expectedOp, nowMs, mode } = input;
	if (!isValidIdentity(scope, expectedOp)) {
		return failureResult(scope, mode, nowMs, {
			code: 'missing-identity',
			message: 'Scope must specify appId, userId, accountId, provider and matching operation.',
			retryable: false
		});
	}
	if (!input.isAccountOwnedByUser(scope.userId, scope.accountId, scope.provider)) {
		return failureResult(scope, mode, nowMs, {
			code: 'account-mismatch',
			message: 'Linked account does not belong to the requesting user.',
			retryable: false
		});
	}
	const grant = input.grants.get(scopeKey(scope));
	if (!grant) {
		return failureResult(scope, mode, nowMs, {
			code: 'denied',
			message: 'No active grant for this app, user, account, provider and operation.',
			retryable: false
		});
	}
	if (isGrantInactive(grant, nowMs)) {
		return failureResult(scope, mode, nowMs, {
			code: 'revoked',
			message: 'Grant has been revoked or expired.',
			retryable: false
		});
	}
	return undefined;
}

export function clampRequestLimit<Req extends { pagination?: { limit?: number; cursor?: string } }>(
	request: Req,
	maxPageSize: number
): Req {
	if (!request.pagination?.limit) return request;
	const clamped = Math.max(1, Math.min(request.pagination.limit, maxPageSize));
	return { ...request, pagination: { ...request.pagination, limit: clamped } };
}

export function checkScopeCooldown(input: {
	scope: MediaReadScope;
	mode: 'mock' | 'live';
	nowMs: number;
	minCooldownMs: number;
	inFlight: boolean;
	lastFetchMs?: number;
}): MediaReadFailure | undefined {
	const remaining =
		input.lastFetchMs !== undefined ? input.minCooldownMs - (input.nowMs - input.lastFetchMs) : 0;
	if (!input.inFlight && remaining <= 0) return undefined;
	return failureResult(input.scope, input.mode, input.nowMs, {
		code: 'throttled',
		message: 'Scope read cooldown or single-flight lock is active.',
		retryable: true,
		retryAfterMs: Math.max(remaining, 1000)
	});
}
