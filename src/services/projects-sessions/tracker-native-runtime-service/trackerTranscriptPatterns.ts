// @harness-uid u_bl6xl2h4a3
import { createHash } from 'node:crypto';

const formats = {
	'Google OAuth client secret': /\bGOCSPX-[A-Za-z0-9_-]{20,160}(?![A-Za-z0-9_-])/u,
	'Google API key': /\bAIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/u,
	'Stripe API key': /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,200}\b/u,
	'Stripe webhook signing secret': /\bwhsec_[A-Za-z0-9]{16,200}\b/u,
	'OpenAI API key':
		/\bsk-(?:(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,250}|[A-Za-z0-9]{20,160})(?![A-Za-z0-9_-])/u,
	'GitHub token': /\b(?:gh[pousr]_[A-Za-z0-9]{36,160}|github_pat_[A-Za-z0-9_]{60,200})\b/u,
	'npm token': /\bnpm_[A-Za-z0-9]{36,100}\b/u,
	'Cloudflare API token':
		/\b(?:CLOUDFLARE_API_TOKEN|CF_API_TOKEN)\s*["\\]*\s*[:=]\s*["'\\]*[A-Za-z0-9_-]{40}(?![A-Za-z0-9_-])/iu,
	'Twilio credential':
		/\b(?:AC|SK)[a-f0-9]{32}\b[^\r\n]{0,400}?\b(?:TWILIO_(?:AUTH_TOKEN|API_KEY_SECRET)|auth[_ ]?token|secret)\s*["\\]*\s*[:=]\s*["'\\]*[a-f0-9]{32}\b|\bTWILIO_(?:AUTH_TOKEN|API_KEY_SECRET)\s*["\\]*\s*[:=]\s*["'\\]*[a-f0-9]{32}\b/iu,
	'Private key': /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----\s*(?:\\[rn]\s*)*[A-Za-z0-9+/]{16}/u
} as const;

const awsType = 'AWS access key ID';
const awsId = /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/gu;
const awsExampleIds = new Set(['AKIA' + 'IOSFODNN7EXAMPLE', 'ASIA' + 'IOSFODNN7EXAMPLE']);
const presignedParameter = /(?:[?&]|&amp;|\\u0026)(?:AWSAccessKeyId|X-Amz-Credential)=[\x60]?$/iu;
const secretAccessKey =
	/\b(?:aws_)?secret_?access_?key["'\\\s]*[:=]["'\\\s]*[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+])/iu;
const sessionToken = /\b(?:aws_)?session_?token["'\\\s]*[:=]["'\\\s]*[A-Za-z0-9/+=]{32,}/iu;
const noOwnedKeys: ReadonlySet<string> = new Set();
const awsContextBytes = 512;

/** Match exposures without returning raw credential text. Output redaction keeps its stricter ID check. */
export function trackerTranscriptMatches(
	bytes: Buffer,
	offset: number,
	awsPolicy: ReadonlySet<string> | 'redact-output' = noOwnedKeys
) {
	const text = bytes.toString('latin1');
	const hits: { type: string; byte: number; awsKeyHash?: string }[] = Object.entries(
		formats
	).flatMap(([type, pattern]) => {
		let start: number | undefined;
		for (const match of text.matchAll(new RegExp(pattern, pattern.flags + 'g')))
			start = match.index;
		return start === undefined ? [] : [{ type, byte: offset + start }];
	});
	for (const { 0: keyId, index } of text.matchAll(awsId)) {
		const byte = offset + index;
		if (awsPolicy === 'redact-output') {
			hits.push({ type: awsType, byte });
		} else if (isAwsExposure(text, index, keyId, awsPolicy)) {
			const awsKeyHash = createHash('sha256')
				.update('tracker-aws-key:' + keyId)
				.digest('hex');
			hits.push({ type: awsType, byte, awsKeyHash });
		}
	}
	return hits;
}

function isAwsExposure(text: string, index: number, keyId: string, ownedKeys: ReadonlySet<string>) {
	if (awsExampleIds.has(keyId)) return false;
	if (presignedParameter.test(text.slice(Math.max(0, index - 64), index))) return false;
	if (ownedKeys.has(keyId)) return true;
	// Pair fields within one bounded transcript record. Escaped line breaks are part of its payload.
	const before = text.slice(Math.max(0, index - awsContextBytes), index);
	const after = text.slice(index + keyId.length, index + keyId.length + awsContextBytes);
	const record = (
		before.slice(before.lastIndexOf('\n') + 1) +
		keyId +
		after.split('\n', 1)[0]
	).replace(/\\+[rn]/gu, ' ');
	// A second ID makes adjacent fields ambiguous. Avoid attributing them to the wrong key.
	return (
		Array.from(record.matchAll(awsId)).every(([id]) => id === keyId) &&
		secretAccessKey.test(record) &&
		(!keyId.startsWith('ASIA') || sessionToken.test(record))
	);
}
