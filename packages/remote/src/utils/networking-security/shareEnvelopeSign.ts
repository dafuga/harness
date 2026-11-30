// @harness-uid u_epb7ijue5d
import type { SealedDeviceKeys } from '../../models/networking-security/Sealed.types';
import type {
	ShareEnvelopeWire,
	ShareOpenedEnvelope
} from '../../models/networking-security/Share.types';

/**
 * Signs exact UTF-8 detached envelope `body` bytes with canonical low-S ECDSA P-256 SHA-256
 * over `"harness/share/v1/envelope\0" || utf8(body)` and returns `{ body, senderSig }`.
 */
export async function shareEnvelopeSign(
	signer: SealedDeviceKeys,
	body: string
): Promise<ShareEnvelopeWire> {
	void signer;
	void body;
	throw new Error('Not implemented');
}

/**
 * Parses and validates the `{ body, senderSig }` detached wrapper and decodes `body` JSON,
 * throwing `ShareError('ENVELOPE_INVALID', ...)` if malformed.
 */
export function parseShareEnvelopeWire(raw: unknown): {
	wire: ShareEnvelopeWire;
	parsed: Record<string, unknown>;
} {
	void raw;
	throw new Error('Not implemented');
}

/**
 * Verifies canonical low-S ECDSA P-256 `senderSig` over `"harness/share/v1/envelope\0" || utf8(body)`,
 * throwing `ShareError('NON_CANONICAL_SIGNATURE')` for valid-range high-S or `INVALID_SIGNATURE` otherwise.
 */
export async function verifyShareEnvelopeSig(
	body: string,
	senderSig: string,
	signingPublic: string
): Promise<void> {
	void body;
	void senderSig;
	void signingPublic;
	throw new Error('Not implemented');
}

/**
 * Builds a sanitized `{ status: 'unsupported-version', unverifiedFutureVersion: true, ... }`
 * notice with bounded string lengths for envelopes with `v > 1` or `minReaderVersion > 1`.
 */
export function sanitizeUnsupportedEnvelope(
	parsed: Record<string, unknown>
): Extract<ShareOpenedEnvelope, { status: 'unsupported-version' }> {
	void parsed;
	throw new Error('Not implemented');
}
