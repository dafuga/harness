// @harness-uid u_pt7qqzvveg
import type {
	InboundWatchRedactionInput,
	InboundWatchRedactionResult
} from './redactInboundWatchSummary.types';

const HARD_MAX_LENGTH = 500;
const REDACTED = '[REDACTED]';

const PRIVATE_KEY_PATTERN =
	/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const DATA_URI_PATTERN = /data:[a-z0-9/+.-]+;base64,[A-Za-z0-9+/=]{16,}/gi;
const BEARER_PATTERN = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const API_KEY_PATTERN =
	/\b(?:sk-(?:ant|proj|live|test)-[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|xapp-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|ya29\.[A-Za-z0-9._-]{12,}|1\/\/[A-Za-z0-9._-]{16,}|glpat-[A-Za-z0-9_-]{16,}|npm_[A-Za-z0-9]{20,})\b/g;
const SIGNED_URL_PARAM_PATTERN =
	/([?&](?:token|sig|signature|key|api_key|apikey|access_token|auth|code|secret|password|x-amz-signature|x-amz-credential|x-amz-security-token)=)([^&\s]+)/gi;
const OTP_AFTER_LABEL_PATTERN =
	/\b((?:verification|verify|security|login|sign-?in|one-?time|2fa|mfa|auth(?:entication)?|confirmation)?\s*(?:code|otp|pin|passcode)\s*(?:is|:|=|-)?\s*)(\d{3,4}-\d{3,4}|\d{4,8})\b/gi;
const OTP_BEFORE_LABEL_PATTERN =
	/\b(\d{3,4}-\d{3,4}|\d{4,8})(\s+(?:is\s+your\s+)?(?:verification|security|login|one-?time|2fa|mfa)?\s*(?:code|otp|pin|passcode))\b/gi;
const SECRET_KV_PATTERN =
	/\b((?:password|passwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token)\s*[:=]\s*)([^\s,;]+)/gi;
const LONG_BASE64_PATTERN = /(?:^|(?<=[\s:=,"']))[A-Za-z0-9+/_-]{48,}={0,2}(?=$|[\s,;"'&])/g;

function stripHtmlAndControl(text: string): string {
	return text
		.replace(/<style[\s\S]*?<\/style>/gi, ' ')
		.replace(/<script[\s\S]*?<\/script>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function applyReplacement(
	text: string,
	pattern: RegExp,
	replacer: string | ((...args: string[]) => string)
): { text: string; hits: number } {
	let hits = 0;
	const next = text.replace(pattern, (...args) => {
		hits += 1;
		return typeof replacer === 'function' ? replacer(...args) : replacer;
	});
	return { text: next, hits };
}

function redactSecrets(text: string): { text: string; redactedCount: number } {
	let current = text;
	let redactedCount = 0;
	const rules: Array<[RegExp, string | ((...args: string[]) => string)]> = [
		[PRIVATE_KEY_PATTERN, REDACTED],
		[DATA_URI_PATTERN, REDACTED],
		[BEARER_PATTERN, (_m, scheme) => `${scheme} ${REDACTED}`],
		[JWT_PATTERN, REDACTED],
		[API_KEY_PATTERN, REDACTED],
		[SIGNED_URL_PARAM_PATTERN, (_m, prefix) => `${prefix}${REDACTED}`],
		[OTP_AFTER_LABEL_PATTERN, (_m, prefix) => `${prefix}${REDACTED}`],
		[OTP_BEFORE_LABEL_PATTERN, (_m, _code, suffix) => `${REDACTED}${suffix}`],
		[SECRET_KV_PATTERN, (_m, prefix) => `${prefix}${REDACTED}`],
		[LONG_BASE64_PATTERN, REDACTED]
	];
	for (const [pattern, replacer] of rules) {
		const step = applyReplacement(current, pattern, replacer);
		current = step.text;
		redactedCount += step.hits;
	}
	return { text: current, redactedCount };
}

function safeIsoTime(receivedAt: number): string {
	return Number.isFinite(receivedAt) && Math.abs(receivedAt) <= 8.64e15
		? new Date(receivedAt).toISOString()
		: 'unknown';
}

function formatHeader(input: InboundWatchRedactionInput, redactedSubject?: string): string {
	const when = safeIsoTime(input.receivedAt);
	const accountPart = input.account ? ` (${input.account})` : '';
	const subjectPart = redactedSubject ? ` | ${redactedSubject}` : '';
	return `[watch:${input.channel}${accountPart}] from ${input.sender} at ${when}${subjectPart}: `;
}

function truncateSnippet(text: string, available: number): { snippet: string; truncated: boolean } {
	if (text.length <= available) return { snippet: text, truncated: false };
	const snippet =
		available > 3 ? `${text.slice(0, available - 3).trimEnd()}...` : text.slice(0, available);
	return { snippet, truncated: true };
}

/** Redacts secrets, OTPs, signed URLs, and raw blobs, capping the summary to <= 500 chars. */
export function redactInboundWatchSummary(
	input: InboundWatchRedactionInput
): InboundWatchRedactionResult {
	const limit = Math.min(HARD_MAX_LENGTH, Math.max(80, input.maxLength ?? HARD_MAX_LENGTH));
	const bodyStep = redactSecrets(stripHtmlAndControl(input.body));
	const subjectStep = input.subject
		? redactSecrets(stripHtmlAndControl(input.subject))
		: { text: '', redactedCount: 0 };
	const senderStep = redactSecrets(stripHtmlAndControl(input.sender));
	const senderClean = senderStep.text.slice(0, 80) || 'unknown';
	const header = formatHeader(
		{ ...input, sender: senderClean },
		subjectStep.text ? subjectStep.text.slice(0, 120) : undefined
	);
	const available = Math.max(0, limit - header.length);
	const { snippet, truncated } = truncateSnippet(bodyStep.text, available);
	const summary = (header + snippet).slice(0, limit);
	return {
		summary,
		snippet,
		redactedCount: bodyStep.redactedCount + subjectStep.redactedCount + senderStep.redactedCount,
		truncated
	};
}
