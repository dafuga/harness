// @harness-uid u_bl6xl2h4a3
import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';

const formats = {
	'Google OAuth client secret': /\bGOCSPX-[A-Za-z0-9_-]{20,160}(?![A-Za-z0-9_-])/u,
	'Google API key': /\bAIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/u,
	'Stripe API key': /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{24,200}\b/u,
	'Stripe webhook signing secret': /\bwhsec_[A-Za-z0-9]{32,200}\b/u,
	// Hyphens and underscores are part of base64url, including in Codex reasoning blobs.
	'OpenAI API key':
		/(?<![A-Za-z0-9_-])sk-(?:(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,250}|[A-Za-z0-9]{20,160})(?![A-Za-z0-9_-])/u,
	'GitHub token': /\b(?:gh[pousr]_[A-Za-z0-9]{36,160}|github_pat_[A-Za-z0-9_]{60,200})\b/u,
	'npm token': /\bnpm_[A-Za-z0-9]{36,100}\b/u,
	'AWS access key ID': /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/u,
	'Cloudflare API token':
		/\b(?:CLOUDFLARE_API_TOKEN|CF_API_TOKEN)\s*["\\]*\s*[:=]\s*["'\\]*[A-Za-z0-9_-]{40}(?![A-Za-z0-9_-])/iu,
	'Twilio credential':
		/\b(?:AC|SK)[a-f0-9]{32}\b[^\r\n]{0,400}?\b(?:TWILIO_(?:AUTH_TOKEN|API_KEY_SECRET)|auth[_ ]?token|secret)\s*["\\]*\s*[:=]\s*["'\\]*[a-f0-9]{32}\b|\bTWILIO_(?:AUTH_TOKEN|API_KEY_SECRET)\s*["\\]*\s*[:=]\s*["'\\]*[a-f0-9]{32}\b/iu,
	'Private key': /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----\s*(?:\\[rn]\s*)*[A-Za-z0-9+/]{16}/u
} as const;

/** SHA-256 of keys Stripe prints in its own public repositories, so they are nobody's secret. */
const publishedSamples: ReadonlySet<string> = new Set([
	// The test key in the stripe-php v7.0.0 README.
	'f2d6ca16515033e5dce14eba840b979d27b5cbae24bb3e5bf484339667f86397'
]);
const awsId = /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/gu;
const presignedParameter = /(?:[?&]|&amp;|\\u0026)(?:AWSAccessKeyId|X-Amz-Credential)=[\x60]?$/iu;
const secretAccessKey =
	/\b(?:aws_)?secret_?access_?key["'\\\s]*[:=]["'\\\s]*[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+])/iu;
const sessionToken = /\b(?:aws_)?session_?token["'\\\s]*[:=]["'\\\s]*[A-Za-z0-9/+=]{32,}/iu;
const awsContextBytes = 512;
const base62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** Every private key block starts alike, so its match cannot tell two keys apart. */
const unidentified: ReadonlySet<string> = new Set(['Private key']);

export const trackerSecretTypes = Object.keys(formats);

/**
 * Return the type, latest byte position and digest of each distinct value, without returning
 * matched text. Positions rise within a type, and published samples and unqualified hits are skipped.
 */
export function trackerTranscriptMatches(
	bytes: Buffer,
	offset: number,
	samples = publishedSamples
) {
	const text = bytes.toString('latin1');
	return Object.entries(formats).flatMap(([type, pattern]) => {
		const latest = new Map<string | undefined, number>();
		for (const match of text.matchAll(new RegExp(pattern, pattern.flags + 'g'))) {
			const digest = valueDigest(match[0]);
			if (samples.has(digest) || !qualifies(type, text, match.index, match[0])) continue;
			latest.set(unidentified.has(type) ? undefined : digest, match.index);
		}
		return [...latest]
			.sort(([, first], [, second]) => first - second)
			.map(([digest, start]) => ({ type, byte: offset + start, ...(digest && { digest }) }));
	});
}

/** The digest of the value that starts these bytes, for a format whose match identifies it. */
export function trackerTranscriptDigest(bytes: Buffer, type: string): string | undefined {
	const pattern = Object.entries(formats).find(([name]) => name === type)?.[1];
	if (!pattern || unidentified.has(type)) return undefined;
	const match = new RegExp(pattern, pattern.flags + 'y').exec(bytes.toString('latin1'));
	return match ? valueDigest(match[0]) : undefined;
}

function valueDigest(value: string): string {
	return createHash('sha256').update(value).digest('hex');
}

function qualifies(type: string, text: string, index: number, value: string): boolean {
	if (type === 'AWS access key ID') return isAwsExposure(text, index, value);
	if (type === 'GitHub token') return isGitHubExposure(value);
	if (type === 'OpenAI API key') return !/^[a-z_-]+$/u.test(value);
	return true;
}

function isGitHubExposure(value: string): boolean {
	if (value.startsWith('github_pat_')) return true;
	const suffix = value.slice(4);
	let remaining = crc32(Buffer.from(suffix.slice(0, -6), 'ascii')) >>> 0;
	let expected = '';
	for (let i = 0; i < 6; i++) {
		expected = base62[remaining % 62] + expected;
		remaining = Math.floor(remaining / 62);
	}
	return suffix.slice(-6) === expected;
}

/** A key ID that is not a documented example or a URL parameter, and sits beside its secret. */
function isAwsExposure(text: string, index: number, keyId: string): boolean {
	if (keyId.includes('EXAMPLE')) return false;
	if (presignedParameter.test(text.slice(Math.max(0, index - 64), index))) return false;
	const before = text.slice(Math.max(0, index - awsContextBytes), index);
	const after = text.slice(index + keyId.length, index + keyId.length + awsContextBytes);
	const record = (
		before.slice(before.lastIndexOf('\n') + 1) +
		keyId +
		after.split('\n', 1)[0]
	).replace(/\\+[rn]/gu, ' ');
	return (
		Array.from(record.matchAll(awsId)).every(([id]) => id === keyId) &&
		secretAccessKey.test(record) &&
		(!keyId.startsWith('ASIA') || sessionToken.test(record))
	);
}
