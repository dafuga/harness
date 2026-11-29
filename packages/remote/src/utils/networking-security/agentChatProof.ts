// @harness-uid u_fo3cn23nkm
import { cryptoSource, fromBase64Url, remoteBytes, sha256, toBase64Url } from './remoteBytes';
import { sealedSigningCurve } from './sealedDevice';
import type { AgentChatRequestBinding } from './agentChatProof.types';

const signatureAlgorithm = { name: 'ECDSA', hash: 'SHA-256' };
const validityMs = 60_000;
const clockSkewMs = 10_000;

async function proofBytes(binding: AgentChatRequestBinding, expiresAt: number) {
	const { account, device, method, path, body } = binding;
	const hash = toBase64Url(await sha256(remoteBytes(body)));
	const fields = JSON.stringify([account, device, method, path, hash, expiresAt]);
	return cryptoSource(remoteBytes('harness/sealed/v1/chat-request\0' + fields));
}

/** Signs the exact chat request with the enrolled device's P-256 private key. */
export async function agentChatProof(
	binding: AgentChatRequestBinding,
	key: CryptoKey,
	now: number
): Promise<string> {
	const expiresAt = now + validityMs;
	const bytes = await proofBytes(binding, expiresAt);
	const proof = await crypto.subtle.sign(signatureAlgorithm, key, bytes);
	return expiresAt + '.' + toBase64Url(new Uint8Array(proof));
}

/** Verifies account, device, route and exact body before a chat operation can run. */
export async function verifyAgentChatProof(
	binding: AgentChatRequestBinding,
	proof: string,
	signingPublic: string,
	now: number
): Promise<boolean> {
	const parts = /^(\d{13})\.([A-Za-z0-9_-]{86})$/.exec(proof);
	if (!parts) return false;
	const expiresAt = Number(parts[1]);
	if (now > expiresAt + clockSkewMs || expiresAt > now + validityMs + clockSkewMs) return false;
	try {
		const publicKey = await crypto.subtle.importKey(
			'raw',
			cryptoSource(fromBase64Url(signingPublic)),
			sealedSigningCurve,
			false,
			['verify']
		);
		return await crypto.subtle.verify(
			signatureAlgorithm,
			publicKey,
			cryptoSource(fromBase64Url(parts[2]!)),
			await proofBytes(binding, expiresAt)
		);
	} catch {
		return false;
	}
}
