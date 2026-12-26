import { afterAll, beforeAll, expect, test } from 'vitest';
import { toBase64Url } from '../../../remote/src/utils/networking-security/remoteBytes';
import { sealedRecord } from '../../../remote/src/utils/networking-security/sealedRecord';
import {
	newScopeKeys,
	sealedScopeKeys
} from '../../../remote/src/utils/networking-security/sealedScopeKeys';
import type { ScopeKeys } from '../../../remote/src/models/networking-security/Sealed.types';
import { startSync } from '../support/syncFixture';
import type { SyncFixture } from '../support/syncFixture.types';

const OWNER_SESSION = 'session-a';
const STRANGER_B = 'session-b';
const STRANGER_C = 'session-c';
const device = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
const headers = { 'X-Harness-Device': device };
const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));

let f: SyncFixture;
beforeAll(async () => {
	f = await startSync({ ownerId: 'google:fixture-a', nonOwnerStorageLimitBytes: 2200 });
}, 120_000);
afterAll(async () => {
	await f?.stop();
});

async function scope(): Promise<{ keys: ScopeKeys; id: string }> {
	const raw = newScopeKeys();
	return { keys: await sealedScopeKeys(raw), id: toBase64Url(raw.scopeId) };
}

async function envelope(keys: ScopeKeys, objectId: Uint8Array, revision: bigint, value: object) {
	return toBase64Url(await sealedRecord(keys, { objectId, revision }, value));
}

test('non-owners share one sync storage total with a clear no-charge refusal while owner is unaffected', async () => {
	const { keys, id } = await scope();
	const objId = random(32);
	const objIdStr = toBase64Url(objId);

	// Stranger B stores a ~1100-byte object, using roughly half of the 2200-byte non-owner pool.
	const v1 = await envelope(keys, objId, 1n, { payload: 'a'.repeat(1000) });
	const resB = await f.call(STRANGER_B, 'PUT', `objects/${id}/${objIdStr}`, {
		body: v1,
		headers
	});
	expect(resB.status).toBe(201);

	// Stranger C tries to store a ~1500-byte op: exceeds the shared 2200-byte pool.
	const opC = await envelope(keys, random(32), 0n, { payload: 'b'.repeat(900) });
	const refused = await f.call(STRANGER_C, 'POST', `ops/${id}`, { body: [opC], headers });
	expect(refused.status).toBe(507);
	const refusedBody = (await refused.json()) as Record<string, unknown>;
	expect(refusedBody).toMatchObject({
		error: 'storage-limit-reached',
		limitBytes: 2200
	});
	expect(String(refusedBody.message)).toContain('no charge');

	// Verify nothing was stored for Stranger C.
	const opsRead = (await (await f.call(STRANGER_C, 'GET', `ops/${id}`, { headers })).json()) as {
		ops: unknown[];
	};
	expect(opsRead.ops).toEqual([]);

	// Non-owner reads still work while pool is nearly full.
	const getB = await f.call(STRANGER_B, 'GET', `objects/${id}/${objIdStr}`, { headers });
	expect(getB.status).toBe(200);

	// Owner is completely unaffected and can store a large object exceeding the non-owner limit.
	const ownerObjId = random(32);
	const ownerEnv = await envelope(keys, ownerObjId, 1n, { payload: 'z'.repeat(3000) });
	const ownerRes = await f.call(OWNER_SESSION, 'PUT', `objects/${id}/${toBase64Url(ownerObjId)}`, {
		body: ownerEnv,
		headers
	});
	expect(ownerRes.status).toBe(201);

	// Shrinking Stranger B's object frees bytes in the non-owner pool so Stranger C can now write.
	const v2Small = await envelope(keys, objId, 2n, { payload: 'x' });
	const shrinkRes = await f.call(STRANGER_B, 'PUT', `objects/${id}/${objIdStr}`, {
		body: v2Small,
		headers
	});
	expect(shrinkRes.status).toBe(201);

	const retryC = await f.call(STRANGER_C, 'POST', `ops/${id}`, { body: [opC], headers });
	expect(retryC.status).toBe(201);
}, 60_000);
