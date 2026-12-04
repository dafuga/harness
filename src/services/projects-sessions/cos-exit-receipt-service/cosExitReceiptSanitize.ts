// @harness-uid u_wtee3shv7l
const secretPatterns = [
	/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}\b/g,
	/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b/g,
	/\bxox[baprs]-[A-Za-z0-9-]{12,}\b/g,
	/\bAIza[0-9A-Za-z_-]{20,}\b/g,
	/\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*\b/gi,
	/(?:token|secret|password|apikey|api_key)\s*[:=]\s*[^\s,;]{6,}/gi
];

/** Keep receipt metadata free of control characters, transcripts, and credentials. */
export function sanitizeCosReceiptText(
	value: string | null | undefined,
	maxLength = 200
): string | null {
	if (!value) return null;
	let clean = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
	for (const pattern of secretPatterns) clean = clean.replace(pattern, '[REDACTED]');
	if (!clean) return null;
	return clean.length > maxLength ? clean.slice(0, maxLength) : clean;
}

export function sanitizeCommandName(value: string | null | undefined): string | null {
	if (!value) return null;
	const trimmed = value.trim();
	return /^[-a-zA-Z0-9._+]{1,80}$/.test(trimmed) ? trimmed : null;
}
