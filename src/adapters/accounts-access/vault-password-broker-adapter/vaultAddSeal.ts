// @harness-uid u_oha7mpzwba
import {
	createCipheriv,
	createHash,
	diffieHellman,
	generateKeyPairSync,
	hkdfSync,
	randomBytes
} from 'node:crypto';
import { VaultSealAdapter } from '../VaultSealAdapter';
import type { VaultAddBinding, VaultAddBox } from '../VaultPasswordBrokerAdapter.types';

const seal = new VaultSealAdapter();
const ADD_INFO = Buffer.from('credential-broker/vault-add/v1', 'ascii');
const ZERO_NONCE = Buffer.alloc(12);

/**
 * Seals a CB-VAULT-ADD-V1 box byte-compatible with credential-broker and Harness iOS Vault.
 * Zeroes shared secret, derived symmetric key and plaintext UTF-8 buffer in finally.
 */
export function sealVaultAddBox(
	binding: VaultAddBinding,
	importKey: string,
	purpose: 'preview' | 'login',
	payload: Buffer
): VaultAddBox {
	const recipient = seal.signingKey(importKey);
	const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
	const exported = pair.publicKey.export({ format: 'jwk' });
	const senderPublicKey = Buffer.concat([
		Buffer.from([4]),
		Buffer.from(exported.x ?? '', 'base64url'),
		Buffer.from(exported.y ?? '', 'base64url')
	]).toString('base64url');
	const salt = randomBytes(32);
	const aad = vaultAddAad(binding, purpose);
	const shared = diffieHellman({ privateKey: pair.privateKey, publicKey: recipient });
	let key: Buffer | undefined;
	try {
		key = Buffer.from(hkdfSync('sha256', shared, salt, ADD_INFO, 32));
		const cipher = createCipheriv('chacha20-poly1305', key, ZERO_NONCE, { authTagLength: 16 });
		cipher.setAAD(aad, { plaintextLength: payload.length });
		const body = Buffer.concat([cipher.update(payload), cipher.final(), cipher.getAuthTag()]);
		return {
			senderPublicKey,
			salt: salt.toString('base64url'),
			ciphertext: body.toString('base64url')
		};
	} finally {
		shared.fill(0);
		key?.fill(0);
	}
}

/** Builds a UTF-8 JSON buffer for preview or login payload without retaining strings longer than needed. */
export function buildLoginPayloadBuffer(username: string, password?: Buffer): Buffer {
	if (!password) return Buffer.from(JSON.stringify({ username }), 'utf8');
	const escapedUser = JSON.stringify(username);
	const escapedPassword = JSON.stringify(password.toString('utf8'));
	return Buffer.from(`{"username":${escapedUser},"password":${escapedPassword}}`, 'utf8');
}

/** Computes SHA-256 hex digest of raw bytes decoded from a base64url key. */
export function vaultKeyFingerprint(base64urlKey: string): string {
	return createHash('sha256').update(Buffer.from(base64urlKey, 'base64url')).digest('hex');
}

function vaultAddAad(binding: VaultAddBinding, purpose: 'preview' | 'login'): Buffer {
	const fields = [
		'CB-VAULT-ADD-V1',
		binding.origin,
		binding.addId,
		binding.recipientDeviceId,
		binding.importKeyFingerprint,
		binding.service,
		binding.domain,
		String(binding.expiresAt),
		...(binding.operation ? [binding.operation] : []),
		purpose
	];
	return Buffer.from(fields.join('\n'), 'ascii');
}
