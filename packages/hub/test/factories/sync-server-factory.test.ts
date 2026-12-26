import { expect, test } from 'vitest';
import {
	checkNonOwnerSyncReserve,
	checkSyncChainLink,
	confirmSyncReceipt,
	DEFAULT_SYNC_NON_OWNER_STORAGE_LIMIT_BYTES,
	hasDisallowedSyncPath,
	isSyncOwner,
	prepareSyncIntent,
	resolveNonOwnerSyncLimit,
	settleNonOwnerSyncReserve,
	validateSyncRequest
} from '../../src/lib/factories/SyncServerFactory';
import { serveSync } from '../../src/routes/api/sync/syncPolicy';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';
import { SESSION_COOKIE } from '../../src/utils/accounts-access/authCookies';
import { ORIGIN } from '../support/authFixture';

const PREV_HASH = 'b'.repeat(64);
const baseInput = {
	actor: 'acct-1',
	accountId: 'acct-1',
	authorizedScope: 'projects',
	correlationId: 'corr-sync-1',
	method: 'POST',
	syncPath: '/api/sync/v1/chain'
};

test('validates actor, account, scope, correlation id, and allowed sync paths', () => {
	expect(validateSyncRequest({ ...baseInput, actor: 'other' })).toMatchObject({
		ok: false,
		state: 'refused',
		code: 'SCOPE_CHECK_FAILED'
	});
	expect(validateSyncRequest({ ...baseInput, authorizedScope: 'project:synthetic' })).toMatchObject(
		{
			ok: false,
			state: 'refused',
			code: 'SCOPE_CHECK_FAILED'
		}
	);
	expect(validateSyncRequest({ ...baseInput, correlationId: '' })).toMatchObject({
		ok: false,
		state: 'refused',
		code: 'HOST_RECEIPT_MISSING'
	});
	for (const badPath of [
		'/api/other',
		'/api/sync/v1/admin',
		'/api/sync/v1/ops/%2e%2e',
		'/api/sync/v1/ops/a%2fb',
		'/api/sync/v1/ops//x',
		'/api/sync/v1/chain\\x'
	]) {
		expect(hasDisallowedSyncPath(badPath), badPath).toBe(true);
		expect(validateSyncRequest({ ...baseInput, syncPath: badPath })).toMatchObject({
			ok: false,
			state: 'refused',
			code: 'DISALLOWED_PATH'
		});
	}
	expect(validateSyncRequest({ ...baseInput, method: 'DELETE' })).toMatchObject({
		ok: false,
		code: 'DISALLOWED_PATH'
	});
});

test('emits opaque typed intents and enforces linear chain continuity', () => {
	const validated = validateSyncRequest(baseInput);
	expect(validated.ok).toBe(true);
	if (!validated.ok) return;
	const intent = prepareSyncIntent(validated.value);
	expect(intent).toEqual({
		ok: true,
		state: 'awaiting-host-receipt',
		value: {
			kind: 'AppendSealedData',
			operation: 'append',
			method: 'POST',
			syncPath: '/api/sync/v1/chain',
			resource: 'chain',
			actor: 'acct-1',
			accountId: 'acct-1',
			authorizedScope: 'projects',
			correlationId: 'corr-sync-1'
		}
	});
	expect(checkSyncChainLink({ seq: 0, prev: '', headSeq: -1, headHash: null })).toMatchObject({
		ok: true,
		value: { seq: 0 }
	});
	expect(
		checkSyncChainLink({ seq: 0, prev: PREV_HASH, headSeq: -1, headHash: null })
	).toMatchObject({
		ok: false,
		code: 'MISSING_CHANGE_IN_CHAIN'
	});
	expect(
		checkSyncChainLink({ seq: 1, prev: PREV_HASH, headSeq: 0, headHash: PREV_HASH })
	).toMatchObject({
		ok: true,
		value: { seq: 1 }
	});
	expect(
		checkSyncChainLink({ seq: 2, prev: PREV_HASH, headSeq: 0, headHash: PREV_HASH })
	).toMatchObject({
		ok: false,
		code: 'MISSING_CHANGE_IN_CHAIN'
	});
	expect(
		checkSyncChainLink({ seq: 1, prev: 'c'.repeat(64), headSeq: 0, headHash: PREV_HASH })
	).toMatchObject({
		ok: false,
		code: 'MISSING_CHANGE_IN_CHAIN'
	});
});

test('requires a matching trusted host receipt before completing sync', () => {
	const validated = validateSyncRequest({ ...baseInput, method: 'GET' });
	expect(validated.ok).toBe(true);
	if (!validated.ok) return;
	const prepared = prepareSyncIntent(validated.value);
	expect(prepared.ok).toBe(true);
	if (!prepared.ok) return;
	const intent = prepared.value;
	const receipt = {
		trusted: true,
		storeVerified: true,
		correlationId: intent.correlationId,
		accountId: intent.accountId,
		syncPath: intent.syncPath,
		operation: intent.operation,
		status: 200
	};
	expect(confirmSyncReceipt(intent, null)).toMatchObject({
		ok: false,
		code: 'HOST_RECEIPT_MISSING'
	});
	expect(confirmSyncReceipt(intent, { ...receipt, trusted: false })).toMatchObject({
		ok: false,
		code: 'HOST_RECEIPT_MISSING'
	});
	expect(confirmSyncReceipt(intent, { ...receipt, storeVerified: false })).toMatchObject({
		ok: false,
		code: 'HOST_RECEIPT_MISSING'
	});
	expect(confirmSyncReceipt(intent, { ...receipt, accountId: 'other' })).toMatchObject({
		ok: false,
		code: 'HOST_RECEIPT_MISSING'
	});
	expect(confirmSyncReceipt(intent, { ...receipt, status: 500 })).toMatchObject({
		ok: false,
		code: 'HOST_RECEIPT_MISSING'
	});
	for (const patch of [{ status: 200.5 }, { syncPath: 'other' }, { correlationId: 'different' }]) {
		expect(confirmSyncReceipt(intent, { ...receipt, ...patch })).toMatchObject({
			ok: false,
			code: 'HOST_RECEIPT_MISSING'
		});
	}
	expect(confirmSyncReceipt(intent, { ...receipt, status: 101 }).ok).toBe(true);
	expect(confirmSyncReceipt(intent, receipt)).toEqual({
		ok: true,
		state: 'completed',
		value: { correlationId: 'corr-sync-1', status: 200 }
	});
});

test('serveSync rejects disallowed encoded paths before touching database and preserves account isolation', async () => {
	const fixture = overviewFixture();
	const seen: unknown[] = [];
	const statement = {
		bind: (...values: unknown[]) => {
			seen.push(values[0]);
			return statement;
		},
		all: async () => ({ results: [] }),
		run: async () => ({ meta: { changes: 0 } })
	};
	const db = { prepare: () => statement } as unknown as D1Database;
	const { sessions } = fixture.homeDeps();
	const cookie = await fixture.browser(OWNER);
	const headers = {
		cookie: `${SESSION_COOKIE}=${cookie}`,
		'x-harness-device': 'AAAAAAAAAAAAAAAAAAAAAA'
	};
	const bad = new Request(`${ORIGIN}/api/sync/v1/ops/%2e%2e`, { method: 'GET', headers });
	const badRes = await serveSync(bad, { sessions, db, bucket: undefined, accounts: null, now: 0 });
	expect(badRes.status).toBe(404);
	expect(seen).toEqual([]);

	const good = new Request(`${ORIGIN}/api/sync/v1/chain`, { method: 'GET', headers });
	const goodRes = await serveSync(good, {
		sessions,
		db,
		bucket: undefined,
		accounts: null,
		now: 0
	});
	expect(goodRes.status).toBe(200);
	expect(seen).toEqual([OWNER.id]);
	expect(seen).not.toContain(OTHER.id);
});

test('non-owner sync storage reserveLimit checks owner bypass, bounds, holds, and settlement', () => {
	expect(isSyncOwner('acct-1', 'acct-1')).toBe(true);
	expect(isSyncOwner('acct-2', 'acct-1')).toBe(false);
	expect(isSyncOwner('acct-1', undefined)).toBe(false);
	expect(resolveNonOwnerSyncLimit(undefined)).toBe(DEFAULT_SYNC_NON_OWNER_STORAGE_LIMIT_BYTES);
	expect(resolveNonOwnerSyncLimit(1024)).toBe(1024);
	for (const bad of [null, 0, -5, 1.5, NaN]) expect(resolveNonOwnerSyncLimit(bad)).toBeNull();
	expect(checkNonOwnerSyncReserve(512, { allowed: true, usedBytes: 512 }, 1024)).toBe(true);
	expect(checkNonOwnerSyncReserve(512, { allowed: false, usedBytes: 1024 }, 1024)).toBe(false);
	expect(settleNonOwnerSyncReserve(512, 0)).toEqual({ kind: 'settle', spent: 0, unused: 512 });
	expect(settleNonOwnerSyncReserve(512, 200)).toEqual({ kind: 'settle', spent: 200, unused: 312 });
});
