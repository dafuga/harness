import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { reserveLimit } from '@dafuga01/factory-runtime/modules/reserveLimit';
import type {
	SyncChainLinkInput,
	SyncErrorCode,
	SyncHostReceipt,
	SyncIntent,
	SyncMethod,
	SyncOperation,
	SyncRequestInput,
	SyncResult,
	ValidatedSyncRequest
} from './SyncServerFactory.types';

export const SYNC_API_PREFIX = '/api/sync/v1/';
export const DEFAULT_SYNC_NON_OWNER_STORAGE_LIMIT_BYTES = 50 * 1024 * 1024;
export const MAX_SYNC_NON_OWNER_STORAGE_LIMIT_BYTES = 1024 * 1024 * 1024;
export const MAX_SYNC_WRITE_BYTES = 4 * 1024 * 1024;

const syncAccess = checkAccess({
	who: 'signed-in',
	allow: [{ kind: 'browser' }, { kind: 'native' }]
});

export const nonOwnerSyncStorage = reserveLimit({
	defaultLimit: DEFAULT_SYNC_NON_OWNER_STORAGE_LIMIT_BYTES,
	maxLimit: MAX_SYNC_NON_OWNER_STORAGE_LIMIT_BYTES,
	maxPerUse: MAX_SYNC_WRITE_BYTES
});

export function isSyncOwner(accountId: string, ownerId?: string): boolean {
	const owner = ownerId?.trim() ?? '';
	return Boolean(owner && accountId === owner);
}
const ALLOWED_SCOPES = new Set(['projects', 'sync:account']);
const ALLOWED_RESOURCES = new Set(['chain', 'grants', 'ops', 'objects', 'live', 'enroll']);
const HEX_64 = /^[0-9a-f]{64}$/;

function refuse<T>(code: SyncErrorCode, message: string): SyncResult<T> {
	return { ok: false, state: 'refused', code, message };
}

function isSyncMethod(method: string): method is SyncMethod {
	return method === 'GET' || method === 'POST' || method === 'PUT';
}

function hasControlOrSpace(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code <= 32 || code === 127) return true;
	}
	return false;
}

function hasUnsafeSyncChars(path: string): boolean {
	const lower = path.toLowerCase();
	if (hasControlOrSpace(path) || path.includes('\\')) return true;
	if (path.includes('..') || path.includes('://')) return true;
	return lower.includes('%2e') || lower.includes('%2f') || lower.includes('%5c');
}

/** Rejects arbitrary, traversal, encoded-slash, or non-sync paths before any read or write. */
export function hasDisallowedSyncPath(syncPath: string): boolean {
	if (!syncPath.startsWith(SYNC_API_PREFIX) || hasUnsafeSyncChars(syncPath)) return true;
	const parts = syncPath.slice(SYNC_API_PREFIX.length).split('/');
	if (parts.length === 0 || parts.some((part) => part.length === 0)) return true;
	return !ALLOWED_RESOURCES.has(parts[0]);
}

function hasValidScope(input: SyncRequestInput): boolean {
	const actor = input.actor.trim();
	const account = input.accountId.trim();
	if (!actor || !account || actor !== account) return false;
	const decision = syncAccess({ kind: 'browser', actor: { id: actor } });
	return decision.allowed && ALLOWED_SCOPES.has(input.authorizedScope.trim());
}

/**
 * Validates actor, account identity, authorized account scope, correlation id, method, and
 * allowed /api/sync/v1/ path before any sealed storage read or append.
 */
export function validateSyncRequest(input: SyncRequestInput): SyncResult<ValidatedSyncRequest> {
	if (!hasValidScope(input)) {
		return refuse('SCOPE_CHECK_FAILED', 'Actor, account, or scope is not authorized for sync.');
	}
	if (!input.correlationId.trim()) {
		return refuse('HOST_RECEIPT_MISSING', 'Correlation id is missing.');
	}
	if (!isSyncMethod(input.method) || hasDisallowedSyncPath(input.syncPath)) {
		return refuse('DISALLOWED_PATH', 'Requested sync method or path is not allowed.');
	}
	const resource = input.syncPath.slice(SYNC_API_PREFIX.length).split('/')[0];
	return {
		ok: true,
		state: 'reading-sealed-data',
		value: {
			actor: input.actor.trim(),
			accountId: input.accountId.trim(),
			authorizedScope: input.authorizedScope.trim(),
			correlationId: input.correlationId.trim(),
			method: input.method,
			syncPath: input.syncPath,
			resource,
			...(input.sinceOrder !== undefined ? { sinceOrder: input.sinceOrder } : {}),
			...(input.expectedPredecessor !== undefined
				? { expectedPredecessor: input.expectedPredecessor }
				: {})
		}
	};
}

/**
 * Emits a scoped typed intent containing only opaque sync metadata; sealed payloads never enter
 * the intent output or error messages.
 */
export function prepareSyncIntent(validated: ValidatedSyncRequest): SyncResult<SyncIntent> {
	const operation: SyncOperation = validated.method === 'GET' ? 'read' : 'append';
	const kind = operation === 'read' ? 'ReadSealedData' : 'AppendSealedData';
	return {
		ok: true,
		state: 'awaiting-host-receipt',
		value: {
			kind,
			operation,
			method: validated.method,
			syncPath: validated.syncPath,
			resource: validated.resource,
			actor: validated.actor,
			accountId: validated.accountId,
			authorizedScope: validated.authorizedScope,
			correlationId: validated.correlationId,
			...(validated.sinceOrder !== undefined ? { sinceOrder: validated.sinceOrder } : {}),
			...(validated.expectedPredecessor !== undefined
				? { expectedPredecessor: validated.expectedPredecessor }
				: {})
		}
	};
}

/** Verifies linear chain continuity; gaps or wrong predecessors refuse with MISSING_CHANGE_IN_CHAIN. */
export function checkSyncChainLink(input: SyncChainLinkInput): SyncResult<{ seq: number }> {
	const { seq, prev, headSeq, headHash } = input;
	if (!Number.isSafeInteger(seq) || seq < 0) {
		return refuse('MISSING_CHANGE_IN_CHAIN', 'Chain sequence number is invalid.');
	}
	if (seq === 0) {
		return headSeq === -1 && prev === ''
			? { ok: true, state: 'reading-sealed-data', value: { seq } }
			: refuse('MISSING_CHANGE_IN_CHAIN', 'Genesis entry conflicts with existing chain.');
	}
	const validPrev = HEX_64.test(prev) && headHash !== null && prev === headHash;
	return seq === headSeq + 1 && validPrev
		? { ok: true, state: 'reading-sealed-data', value: { seq } }
		: refuse('MISSING_CHANGE_IN_CHAIN', 'Change is missing from the chain; catch up required.');
}

const confirmHost = confirmReceipt({ outcomes: ['completed'] });

/** Confirms a matching trusted host receipt before reporting a sync read or append as successful. */
export function confirmSyncReceipt(
	intent: SyncIntent,
	receipt: SyncHostReceipt | null | undefined
): SyncResult<{ correlationId: string; status: number }> {
	const result = confirmHost(receipt, {
		parse: (value) => {
			const row = value as SyncHostReceipt | null | undefined;
			if (row?.trusted !== true || row.storeVerified !== true) return undefined;
			const { correlationId, accountId, syncPath, operation, status } = row;
			return { correlationId, accountId, syncPath, operation, status };
		},
		match: (row) =>
			row.correlationId === intent.correlationId &&
			row.accountId === intent.accountId &&
			row.syncPath === intent.syncPath &&
			row.operation === intent.operation &&
			Number.isInteger(row.status) &&
			(row.status === 101 || (row.status >= 200 && row.status < 300))
				? 'completed'
				: undefined
	});
	if (!result.confirmed) {
		return refuse('HOST_RECEIPT_MISSING', 'Matching trusted sync host receipt is missing.');
	}
	return {
		ok: true,
		state: 'completed',
		value: { correlationId: result.receipt.correlationId, status: result.receipt.status }
	};
}

export function resolveNonOwnerSyncLimit(configuredLimit?: number | null): number | null {
	return nonOwnerSyncStorage.limit(configuredLimit);
}

export function checkNonOwnerSyncReserve(
	bytes: number,
	quota: { allowed: boolean; usedBytes: number },
	limit: number
): boolean {
	return (
		nonOwnerSyncStorage.amount(bytes) &&
		nonOwnerSyncStorage.held({ allowed: quota.allowed, used: quota.usedBytes }, bytes, limit)
	);
}

export function settleNonOwnerSyncReserve(held: number, actual: number) {
	if (actual === 0) return { kind: 'settle' as const, spent: 0, unused: held };
	return nonOwnerSyncStorage.settle(held, actual);
}
