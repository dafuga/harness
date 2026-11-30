// @harness-uid u_xyxnsitixs
import { ShareError } from '../../models/networking-security/ShareError';

const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const HALF_N = N >> 1n;

function toBigInt(bytes: Uint8Array): bigint {
	let v = 0n;
	for (const b of bytes) v = (v << 8n) | BigInt(b);
	return v;
}

function validS(sig: Uint8Array): bigint | null {
	if (sig.length !== 64) return null;
	const r = toBigInt(sig.subarray(0, 32));
	const s = toBigInt(sig.subarray(32));
	return r > 0n && r < N && s > 0n && s < N ? s : null;
}

/**
 * True when `signature` is a 64-byte raw NIST P-256 `r || s` signature with
 * `1 <= r < n` and canonical low-S `1 <= s <= floor(n / 2)`.
 */
export function isP256LowS(signature: Uint8Array): boolean {
	const s = validS(signature);
	return s !== null && s <= HALF_N;
}

/**
 * Normalizes a 64-byte raw NIST P-256 `r || s` signature to canonical low-S
 * (`if s > n / 2 then s = n - s`), throwing ShareError('INVALID_SIGNATURE') on invalid bounds.
 */
export function shareEcdsaLowS(signature: Uint8Array): Uint8Array {
	const s = validS(signature);
	if (s === null) {
		throw new ShareError('INVALID_SIGNATURE', 'Invalid ECDSA P-256 signature.');
	}
	const out = signature.slice();
	if (s > HALF_N) {
		let v = N - s;
		for (let i = 63; i >= 32; i--) {
			out[i] = Number(v & 0xffn);
			v >>= 8n;
		}
	}
	return out;
}
