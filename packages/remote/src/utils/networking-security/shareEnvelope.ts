// @harness-uid u_nsjrz6ex4w
import type { SealedJsonValue } from '../../models/networking-security/Sealed.types';
import type { ShareOpenedEnvelope } from '../../models/networking-security/Share.types';
import type { OpenShareEnvelopeInput, SealShareEnvelopeInput } from './shareEnvelope.types';

/** Highest ShareEnvelope schema version supported by this Harness build. */
export const SUPPORTED_SHARE_ENVELOPE_VERSION: number = 1;

/**
 * Signs a detached UTF-8 JSON ShareEnvelopeBody with canonical low-S ECDSA P-256 over
 * "harness/share/v1/envelope\0" || utf8(body), refusing writes on stale chains or viewer roles,
 * and seals `{ body, senderSig }` inside an outer sealedRecord bound to objectId and revision.
 */
export async function shareEnvelope<
	TPayload extends Record<string, SealedJsonValue> = Record<string, SealedJsonValue>
>(input: SealShareEnvelopeInput<TPayload>): Promise<Uint8Array> {
	void input;
	throw new Error('Not implemented');
}

/**
 * Opens an outer sealedRecord, verifies resource/epoch/objectId/revision header bindings,
 * safely returns `{ status: 'unsupported-version', unverifiedFutureVersion: true, ... }` for
 * v > 1 or minReaderVersion > 1, and verifies low-S senderSig, admin device key, per-epoch write
 * role (`owner`/`editor`), and minAcceptedEpoch guard for v1 envelopes.
 */
export async function openShareEnvelope<
	TPayload extends Record<string, SealedJsonValue> = Record<string, SealedJsonValue>
>(input: OpenShareEnvelopeInput): Promise<ShareOpenedEnvelope<TPayload>> {
	void input;
	throw new Error('Not implemented');
}
