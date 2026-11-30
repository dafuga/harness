import { expect, test } from 'vitest';
import type { RawScopeKeys } from '../../../src/models/networking-security/Sealed.types';
import type {
	ShareChainEntry,
	UnsignedShareChainEntry
} from '../../../src/models/networking-security/Share.types';
import { ShareError } from '../../../src/models/networking-security/ShareError';
import {
	cryptoSource,
	fromBase64Url,
	toBase64Url,
	toHex
} from '../../../src/utils/networking-security/remoteBytes';
import { sealedDevice } from '../../../src/utils/networking-security/sealedDevice';
import {
	newScopeKeys,
	scopeCommitment,
	sealedScopeKeys
} from '../../../src/utils/networking-security/sealedScopeKeys';
import {
	shareChainEntry,
	shareChainEntryBytes,
	shareChainEntryHash,
	shareCommitment,
	verifyShareChainEntry
} from '../../../src/utils/networking-security/shareChainEntry';
import { isP256LowS } from '../../../src/utils/networking-security/shareEcdsaLowS';

const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;

function flipToHighS(sigBase64Url: string): string {
	const out = fromBase64Url(sigBase64Url);
	let v = 0n;
	for (const b of out.subarray(32)) v = (v << 8n) | BigInt(b);
	let s = P256_N - v;
	for (let i = 63; i >= 32; i--) {
		out[i] = Number(s & 0xffn);
		s >>= 8n;
	}
	return toBase64Url(out);
}

function makeEntry(overrides: Partial<UnsignedShareChainEntry> = {}): UnsignedShareChainEntry {
	return {
		resource: 'res-001',
		seq: 0,
		prev: '',
		at: 1700000000,
		byAccount: 'acct-alice',
		byDevice: 'ignored-device',
		body: { type: 'create', kind: 'list', commitment: 'commit-0' },
		...overrides
	};
}

async function expectInvalidInput(raw: RawScopeKeys): Promise<void> {
	const err = await shareCommitment(raw).catch((e: unknown) => e);
	expect(err).toBeInstanceOf(ShareError);
	expect((err as ShareError).code).toBe('INVALID_INPUT');
}

test('shareCommitment is deterministic, 32 bytes, and domain-separated from scopeCommitment', async () => {
	const raw = newScopeKeys();
	const c1 = await shareCommitment(raw);
	const c2 = await shareCommitment({ ...raw, epoch: 0xffffffff });
	const sealed = await sealedScopeKeys(raw);
	const sealedCommit = await scopeCommitment(raw);

	expect(c1).toHaveLength(32);
	expect(await shareCommitment(raw)).toEqual(c1);
	expect(toHex(c1)).not.toBe(toHex(sealed.commitment));
	expect(toHex(c1)).not.toBe(toHex(sealedCommit));
	expect(toHex(c2)).not.toBe(toHex(c1));
});

test('shareCommitment changes when any key or scopeId byte changes', async () => {
	const raw = newScopeKeys();
	const base = toHex(await shareCommitment(raw));
	for (const k of ['scopeId', 'dataKey', 'indexKey'] as const) {
		const alt = { ...raw, [k]: raw[k].slice() };
		alt[k][0] ^= 1;
		expect(toHex(await shareCommitment(alt))).not.toBe(base);
	}
});

test('shareCommitment throws ShareError INVALID_INPUT for invalid key lengths or epoch', async () => {
	const raw = newScopeKeys();
	await expectInvalidInput({ ...raw, scopeId: new Uint8Array(15) });
	await expectInvalidInput({ ...raw, dataKey: new Uint8Array(31) });
	await expectInvalidInput({ ...raw, indexKey: new Uint8Array(33) });
	for (const epoch of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 0x100000000]) {
		await expectInvalidInput({ ...raw, epoch });
	}
});

test('shareChainEntryBytes encodes domain prefix and canonical JSON without sig', () => {
	const unsigned = makeEntry({ byDevice: 'dev-1' });
	const withSig = { ...unsigned, sig: 'extra-ignored' } as ShareChainEntry;
	const bytes = shareChainEntryBytes(unsigned);
	const text = new TextDecoder().decode(bytes);

	expect(text.startsWith('harness/share/v1/chain\0{')).toBe(true);
	expect(shareChainEntryBytes(withSig)).toEqual(bytes);
	expect(text).not.toContain('extra-ignored');
});

test('shareChainEntry binds byDevice, produces low-S sig, and verifies roundtrip', async () => {
	const signer = await sealedDevice();
	const other = await sealedDevice();
	const entry = await shareChainEntry(signer, makeEntry());

	expect(entry.byDevice).toBe(signer.deviceId);
	expect(isP256LowS(fromBase64Url(entry.sig))).toBe(true);

	const pub = toBase64Url(signer.signingPublic);
	expect(await verifyShareChainEntry(entry, pub)).toBe(true);
	expect(await verifyShareChainEntry(entry, toBase64Url(other.signingPublic))).toBe(false);
});

test('verifyShareChainEntry rejects high-S malleated signatures', async () => {
	const signer = await sealedDevice();
	const entry = await shareChainEntry(signer, makeEntry());
	const highSig = flipToHighS(entry.sig);

	expect(isP256LowS(fromBase64Url(highSig))).toBe(false);
	const rawHighValid = await crypto.subtle.verify(
		{ name: 'ECDSA', hash: 'SHA-256' },
		signer.signing.publicKey,
		cryptoSource(fromBase64Url(highSig)),
		cryptoSource(shareChainEntryBytes(entry))
	);
	expect(rawHighValid).toBe(true);

	const pub = toBase64Url(signer.signingPublic);
	expect(await verifyShareChainEntry({ ...entry, sig: highSig }, pub)).toBe(false);
});

test('verifyShareChainEntry rejects tampered fields and malformed inputs', async () => {
	const signer = await sealedDevice();
	const entry = await shareChainEntry(signer, makeEntry());
	const pub = toBase64Url(signer.signingPublic);

	const tampered: Partial<ShareChainEntry>[] = [
		{ seq: 1 },
		{ prev: 'aa' },
		{ at: entry.at + 1 },
		{ byAccount: 'acct-bob' },
		{ byDevice: 'other-dev' },
		{ resource: 'res-002' },
		{ body: { type: 'leave' } },
		{ sig: 'AAAA' },
		{ sig: '!!!' }
	];
	for (const patch of tampered) {
		expect(await verifyShareChainEntry({ ...entry, ...patch }, pub)).toBe(false);
	}
	expect(await verifyShareChainEntry(entry, 'not-a-valid-key')).toBe(false);
});

test('shareChainEntryHash returns deterministic 64-char lowercase hex digest', async () => {
	const signer = await sealedDevice();
	const entry = await shareChainEntry(signer, makeEntry());
	const { sig, body, byDevice, byAccount, at, prev, resource, seq } = entry;
	const reordered: ShareChainEntry = { sig, body, byDevice, byAccount, at, prev, resource, seq };

	const h1 = await shareChainEntryHash(entry);
	const h2 = await shareChainEntryHash(reordered);
	const hChanged = await shareChainEntryHash({ ...entry, seq: 99 });

	expect(h1).toMatch(/^[0-9a-f]{64}$/);
	expect(h1).toBe(h2);
	expect(hChanged).not.toBe(h1);
});
