const encoder = new TextEncoder();
const decoder = new TextDecoder();
const redacted = '[redacted]';

const credentialPatterns: readonly RegExp[] = [
	/-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z]+ )*PRIVATE KEY-----|$)/g,
	/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
	/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
	/\bsk-[A-Za-z0-9_-]{16,}\b/g,
	/\bAKIA[0-9A-Z]{16}\b/g,
	/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
	/\beyJ[\w-]{4,}\.[\w-]{4,}(?:\.[\w-]*)?/g,
	/\bAuthorization\b["']?\s*[=:][^\n]*/gi,
	/\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
	/\bBasic\s+(?=[A-Za-z0-9+/]*[0-9+/=])[A-Za-z0-9+/]{8,}={0,2}/g,
	/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi,
	/[?&](?:code|sig|signature|key|auth|session|access_token)=[^&\s#]+/gi,
	/[\w.-]*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)(?:[_-]\w+)?["']?\s*[=:]\s*(?:"[^"]*"|'[^']*'|[^\s"'&,;}]+)/gi
];

const runtimeRoot = String.raw`\/(?:Users|home|root|private|tmp|Volumes|var\/(?:folders|tmp))(?![\w.-])`;
const localHost = String.raw`(?:localhost|0\.0\.0\.0|\[::1\]|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3})(?=[:/?#\s"'<>]|$)`;

const locationPatterns: readonly RegExp[] = [
	new RegExp(String.raw`(["'])(?:${runtimeRoot}|[A-Za-z]:[\\/]|file:\/\/)[^"'\n]*\1`, 'g'),
	new RegExp(String.raw`\b(?:https?|wss?):\/\/${localHost}(?::\d{1,5})?(?:[/?#][^\s"'<>]*)?`, 'gi'),
	/\bfile:\/\/[^\s"'<>]*/gi,
	new RegExp(String.raw`(?<![\w.~:/-])${runtimeRoot}[^\s"'<>]*`, 'g'),
	/(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s"'<>|?*]*/g
];

export function sanitizePhoneText(text: string): string {
	return [...credentialPatterns, ...locationPatterns].reduce(
		(output, pattern) => output.replace(pattern, redacted),
		text
	);
}

export function utf8ByteLength(value: string): number {
	return encoder.encode(value).byteLength;
}

export function excerptText(value: string | null | undefined, maxBytes: number): string {
	const safe = encoder.encode(sanitizePhoneText(value ?? '').replace(/\p{C}/gu, ' '));
	if (safe.byteLength <= maxBytes) return decoder.decode(safe);
	return decoder.decode(safe.subarray(0, maxBytes)).replace(/\uFFFD$/, '');
}

export function phoneDate(input: unknown): string | null {
	if (
		typeof input !== 'string' ||
		!input ||
		input.length > 40 ||
		!/^\d{4}-\d{2}-\d{2}(?:$|T[0-9:.+Z-]+$)/.test(input)
	) {
		return null;
	}
	return Number.isFinite(Date.parse(input)) ? input : null;
}

export function clockTime(clock: string | null | undefined): string | null {
	const match = /^(\d{15})-\d{6}-/.exec(clock ?? '');
	return match ? new Date(Number(match[1])).toISOString() : null;
}

export async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
	let output = '';
	for (const byte of new Uint8Array(digest)) output += byte.toString(16).padStart(2, '0');
	return output;
}

export function encodeBase64Url(value: string): string {
	const bytes = encoder.encode(value);
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return globalThis.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeBase64Url(value: string): string | null {
	if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
	try {
		const padded = value.replace(/-/g, '+').replace(/_/g, '/');
		const pad = (4 - (padded.length % 4)) % 4;
		const binary = globalThis.atob(padded + '='.repeat(pad));
		const bytes = new Uint8Array(binary.length);
		for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
		return decoder.decode(bytes);
	} catch {
		return null;
	}
}
