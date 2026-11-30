import { expect, test } from 'vitest';
import { ShareError } from '../../../src/models/networking-security/ShareError';
import { cryptoSource, remoteBytes } from '../../../src/utils/networking-security/remoteBytes';
import { sealedDevice } from '../../../src/utils/networking-security/sealedDevice';
import { isP256LowS, shareEcdsaLowS } from '../../../src/utils/networking-security/shareEcdsaLowS';

const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const HALF_N = N >> 1n;

function to32(v: bigint): Uint8Array {
	const out = new Uint8Array(32);
	for (let i = 31; i >= 0; i--) {
		out[i] = Number(v & 0xffn);
		v >>= 8n;
	}
	return out;
}

function toBigInt(bytes: Uint8Array): bigint {
	let v = 0n;
	for (const b of bytes) v = (v << 8n) | BigInt(b);
	return v;
}

function rawSig(r: bigint, s: bigint): Uint8Array {
	const raw = new Uint8Array(64);
	raw.set(to32(r), 0);
	raw.set(to32(s), 32);
	return raw;
}

function expectInvalid(sig: Uint8Array): void {
	expect(isP256LowS(sig)).toBe(false);
	let err: unknown;
	try {
		shareEcdsaLowS(sig);
	} catch (e) {
		err = e;
	}
	expect(err).toBeInstanceOf(ShareError);
	expect((err as ShareError).code).toBe('INVALID_SIGNATURE');
}

test('accepts valid low-S boundary scalars', () => {
	for (const [r, s] of [
		[1n, 1n],
		[1n, HALF_N],
		[N - 1n, 1n],
		[N - 1n, HALF_N]
	] as const) {
		const sig = rawSig(r, s);
		expect(isP256LowS(sig)).toBe(true);
		const out = shareEcdsaLowS(sig);
		expect(out).not.toBe(sig);
		expect(out).toEqual(sig);
	}
});

test('normalizes high-S boundaries without mutating input', () => {
	for (const [r, s, expectedS] of [
		[42n, HALF_N + 1n, HALF_N],
		[99n, N - 1n, 1n]
	] as const) {
		const sig = rawSig(r, s);
		const snap = sig.slice();
		expect(isP256LowS(sig)).toBe(false);
		const out = shareEcdsaLowS(sig);
		expect(sig).toEqual(snap);
		expect(isP256LowS(out)).toBe(true);
		expect(toBigInt(out.subarray(0, 32))).toBe(r);
		expect(toBigInt(out.subarray(32))).toBe(expectedS);
	}
});

test('rejects out-of-range r and s scalars', () => {
	for (const [r, s] of [
		[0n, 1n],
		[N, 1n],
		[N + 1n, 1n],
		[1n, 0n],
		[1n, N],
		[1n, N + 1n],
		[0n, 0n]
	] as const) {
		expectInvalid(rawSig(r, s));
	}
});

test('rejects wrong signature lengths', () => {
	for (const len of [0, 1, 32, 63, 65, 70, 72]) {
		expectInvalid(new Uint8Array(len).fill(1));
	}
});

test('is idempotent and satisfies double-flip equivalence', () => {
	const r = 0x123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0n;
	const lowS = 0x0fedcba9876543210fedcba9876543210fedcba9876543210fedcba987654321n;
	const lowSig = rawSig(r, lowS);
	const highSig = rawSig(r, N - lowS);

	expect(isP256LowS(lowSig)).toBe(true);
	expect(isP256LowS(highSig)).toBe(false);

	const once = shareEcdsaLowS(highSig);
	const twice = shareEcdsaLowS(once);
	expect(once).toEqual(lowSig);
	expect(twice).toEqual(once);
});

test('normalized WebCrypto P-256 signature verifies and tampered bytes fail', async () => {
	const device = await sealedDevice();
	const alg = { name: 'ECDSA', hash: 'SHA-256' };
	const msg = cryptoSource(remoteBytes('harness/share/v1/test\0payload'));
	const raw = new Uint8Array(await crypto.subtle.sign(alg, device.signing.privateKey, msg));
	const r = toBigInt(raw.subarray(0, 32));
	const s = toBigInt(raw.subarray(32));
	const highSig = rawSig(r, s > HALF_N ? s : N - s);
	expect(isP256LowS(highSig)).toBe(false);

	const canonical = shareEcdsaLowS(highSig);
	expect(isP256LowS(canonical)).toBe(true);
	const verify = (sig: Uint8Array) =>
		crypto.subtle.verify(alg, device.signing.publicKey, cryptoSource(sig), msg);
	expect(await verify(canonical)).toBe(true);

	const tampered = canonical.slice();
	tampered[40] ^= 0x01;
	expect(await verify(tampered)).toBe(false);
});
