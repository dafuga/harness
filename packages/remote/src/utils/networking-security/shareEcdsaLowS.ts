// @harness-uid u_xyxnsitixs
/**
 * True when `signature` is a 64-byte raw NIST P-256 `r || s` signature with
 * `1 <= r < n` and canonical low-S `1 <= s <= floor(n / 2)`.
 */
export function isP256LowS(signature: Uint8Array): boolean {
	void signature;
	throw new Error('Not implemented');
}

/**
 * Normalizes a 64-byte raw NIST P-256 `r || s` signature to canonical low-S
 * (`if s > n / 2 then s = n - s`), throwing ShareError('INVALID_SIGNATURE') on invalid bounds.
 */
export function shareEcdsaLowS(signature: Uint8Array): Uint8Array {
	void signature;
	throw new Error('Not implemented');
}
