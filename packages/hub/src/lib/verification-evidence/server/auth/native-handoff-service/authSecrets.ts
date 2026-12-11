// @harness-uid u_hv3a6p454a
import { base64url } from 'jose';
import type { NativeExchangeInput } from '../../../../../models/accounts-access/HubAuth.types';
import { encoder, sha256Url } from '../../../../../utils/verification-evidence/authSecrets';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Eight characters a person types from the desktop app into the approval page. */
export function userCode(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	const text = [...bytes].map((byte) => CODE_ALPHABET[byte & 31]).join('');
	return `${text.slice(0, 4)}-${text.slice(4)}`;
}

export function normalizeCode(value: string): string {
	return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Reconstructs a pending enrollment's challenge only after its signing key proves possession. */
export async function nativeExchangeChallenge(input: NativeExchangeInput): Promise<string | null> {
	const { enrollment, handoffId, verifier } = input;
	if (!enrollment) return sha256Url(verifier);
	const { requestId, deviceId, signingPublic, kemPublic, signature } = enrollment;
	if (kemPublic === signingPublic) return null;
	const challenge = await sha256Url(
		JSON.stringify([
			'harness/enrollment/handoff/v1',
			verifier,
			requestId,
			deviceId,
			signingPublic,
			kemPublic
		])
	);
	try {
		const publicKey = await importEnrollmentKey('ECDSA', signingPublic, ['verify']);
		await importEnrollmentKey('ECDH', kemPublic, []);
		const proof = encoder.encode(
			JSON.stringify(['harness/enrollment/proof/v1', handoffId, challenge])
		);
		const algorithm = { name: 'ECDSA', hash: 'SHA-256' };
		const valid = await crypto.subtle.verify(
			algorithm,
			publicKey,
			new Uint8Array(base64url.decode(signature)),
			proof
		);
		return valid ? challenge : null;
	} catch {
		return null;
	}
}

function importEnrollmentKey(name: string, value: string, usages: KeyUsage[]): Promise<CryptoKey> {
	const point = new Uint8Array(base64url.decode(value));
	if (point.length !== 65 || point[0] !== 4 || base64url.encode(point) !== value)
		throw new TypeError('Invalid enrollment public key');
	return crypto.subtle.importKey('raw', point, { name, namedCurve: 'P-256' }, false, usages);
}
