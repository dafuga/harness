import type {
	TrackerHubEnv,
	TrackerSyncRequest
} from '../../../models/projects-sessions/TrackerHub.types';
import type { ResolvedNodeAuth } from './trackerSyncAuth.types';

const clockSkewMs = 5 * 60_000;
const trackerAuthorization = /^TrackerHMAC ts=(\d+),sig=([0-9a-f]{64})$/;
const nodeNamePattern = /^[a-z0-9][a-z0-9.-]{0,79}$/;
const nodeSecretPrefix = 'TRACKER_NODE_SECRET_';
const encoder = new TextEncoder();

/** Web Crypto HMAC-SHA256 implementation wire-compatible with TrackerSyncAuthService. */
export class TrackerSyncAuth {
	readonly #secretBytes: Uint8Array<ArrayBuffer>;
	#keyPromise?: Promise<CryptoKey>;

	constructor(secret: string | Uint8Array) {
		this.#secretBytes =
			typeof secret === 'string'
				? encoder.encode(secret)
				: new Uint8Array(secret.slice().buffer as ArrayBuffer);
	}

	async authorizationHeader(
		request: TrackerSyncRequest,
		now: number = Date.now()
	): Promise<string> {
		const message = await signingMessage(request, now);
		const signature = await crypto.subtle.sign('HMAC', await this.hmacKey(), message);
		return `TrackerHMAC ts=${now},sig=${bytesToHex(new Uint8Array(signature))}`;
	}

	async verify(
		request: TrackerSyncRequest,
		authorization: string | undefined,
		now: number = Date.now()
	): Promise<boolean> {
		const match = trackerAuthorization.exec(authorization ?? '');
		if (!match) return false;
		const timestamp = Number(match[1]);
		if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > clockSkewMs) return false;
		const signatureBytes = hexToBytes(match[2]);
		const message = await signingMessage(request, timestamp);
		return crypto.subtle.verify('HMAC', await this.hmacKey(), signatureBytes, message);
	}

	private hmacKey(): Promise<CryptoKey> {
		return (this.#keyPromise ??= crypto.subtle.importKey(
			'raw',
			this.#secretBytes,
			{ name: 'HMAC', hash: 'SHA-256' },
			false,
			['sign', 'verify']
		));
	}
}

export function nodeSecretEnvKey(node: string): string {
	return nodeSecretPrefix + node.toUpperCase().replace(/[^A-Z0-9]/g, '_');
}

/** Resolve per-node or fallback HMAC auth from Worker environment bindings. */
export function resolveHubAuth(env: TrackerHubEnv, peer: string): ResolvedNodeAuth | undefined {
	const nodeSecret = findNodeSecret(env, peer);
	if (nodeSecret)
		return { auth: new TrackerSyncAuth(nodeSecret), scoped: true, secret: nodeSecret };
	const fallback = nonEmptySecret(env.TRACKER_SYNC_SECRET);
	if (fallback) return { auth: new TrackerSyncAuth(fallback), scoped: false, secret: fallback };
	return undefined;
}

/** Name a secret without revealing it, so the hub object can remember that it was revoked. */
export async function secretFingerprint(secret: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`tracker-hub-key:${secret}`));
	return bytesToHex(new Uint8Array(digest));
}

export function findNodeSecret(env: TrackerHubEnv, peer: string): string | undefined {
	if (!nodeNamePattern.test(peer)) return undefined;
	return (
		nonEmptySecret(env[nodeSecretPrefix + peer]) ?? nonEmptySecret(env[nodeSecretEnvKey(peer)])
	);
}

function nonEmptySecret(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

async function signingMessage(
	{ method, pathAndQuery, body = '' }: TrackerSyncRequest,
	timestamp: number
): Promise<Uint8Array<ArrayBuffer>> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(body));
	const bodyHash = bytesToHex(new Uint8Array(digest));
	return encoder.encode(`${method}\n${pathAndQuery}\n${timestamp}\n${bodyHash}`);
}

function bytesToHex(bytes: Uint8Array): string {
	let output = '';
	for (const byte of bytes) output += byte.toString(16).padStart(2, '0');
	return output;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
	for (let index = 0; index < bytes.length; index++) {
		bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
	}
	return bytes;
}
