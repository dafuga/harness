import type { FactoryRunModelRequest } from './factoryRun.types';
import { decodeGeminiReply } from './factoryRunGemini';

const MUSE_MODEL_RE = /^muse-ember-[\w.-]+$/i;
export const PROVIDER_DOWN_STREAM_RE = /retrying\s+meta\s+model\s+stream/i;
export const PROVIDER_DOWN_5XX_RE =
	/\b(?:50[0234]|52[0-9]|overloaded|service\s+unavailable|bad\s+gateway|gateway\s+timeout|upstream\s+(?:error|unavailable|reset)|temporarily\s+unavailable|internal\s+server\s+error)\b/i;
export const RATE_LIMITED_429_RE = /\b(?:429|too\s+many\s+requests|rate[-_\s]?limit(?:ed)?)\b/i;
export const AUTH_REQUIRED_RE =
	/\b(?:not\s+logged\s+in|please\s+sign\s*in|sign\s*in\s+required|login\s+required|unauthenticated|unauthorized|401|expired\s+(?:token|session|auth|login)|invalid\s+(?:token|credentials|api\s*key)|auth(?:entication)?\s+(?:failed|required|expired))\b/i;
const SECRET_SCRUB_RE =
	/(?:Bearer\s+[A-Za-z0-9._~+/=-]{8,}|(?:sk|ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{10,}|sk-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{20,}|(?:api[_-]?key|token|secret|password)\s*[:=]\s*\S+)/gi;

export const MUSE_DEFAULT_TIMEOUT_MS = 240_000;
export const MUSE_CODE_PART_TIMEOUT_MS = 420_000;
const VALID_EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']);

export const MUSE_ENV = {
	NODE_OPTIONS: undefined,
	NODE_PATH: undefined,
	BUN_OPTIONS: undefined,
	META_API_KEY: undefined
};

export function failMuse(code: string, message: string): never {
	throw Object.assign(new Error(`${code}: ${message}`), { code });
}

export function isMuseModel(model: string): boolean {
	return MUSE_MODEL_RE.test(model);
}

export function museReasoningEffort(effort = 'medium'): string {
	return VALID_EFFORTS.has(effort) ? effort : 'medium';
}

export function museTimeoutMsForStep(stepId?: string, overrideMs?: number): number {
	if (typeof overrideMs === 'number' && Number.isSafeInteger(overrideMs) && overrideMs > 0) {
		return overrideMs;
	}
	return stepId === 'code-part' ? MUSE_CODE_PART_TIMEOUT_MS : MUSE_DEFAULT_TIMEOUT_MS;
}

export function museExecArgs(
	model: string,
	effort: string,
	promptFile: string,
	imagePaths: readonly string[] = []
): string[] {
	return [
		'exec',
		'--model',
		model,
		'--preset',
		'empty',
		'--reasoning-effort',
		museReasoningEffort(effort),
		...imagePaths.flatMap((img) => ['--image', img]),
		'--prompt-file',
		promptFile
	];
}

function scrubBase64Png(text: string): string {
	return text.replace(/iVBORw0KGgo[A-Za-z0-9+/=]{200,}/g, '[png-base64-omitted]');
}

export function buildMusePrompt(prompt: string, retryNote = '', hasImages = false): string {
	const guard = hasImages
		? 'Inspect EVERY attached screenshot image carefully. Do NOT call any tools or inspect the filesystem. Return ONLY the required JSON object.'
		: 'Do NOT call any tools or inspect the filesystem. Binary PNG fields are omitted in text mode: verify completeness and accuracy from the supplied DOM inventory, dimensions, sections, crops, and plan text, and return ONLY the required JSON object.';
	return [guard, scrubBase64Png(prompt), retryNote].filter(Boolean).join('\n\n');
}

function extractEventText(line: string): string {
	try {
		const ev = JSON.parse(line) as Record<string, unknown>;
		if (typeof ev.result === 'string') return ev.result;
		const payload = ev.payload as Record<string, unknown> | undefined;
		if (typeof payload?.text === 'string') return payload.text;
		if (typeof payload?.content === 'string') return payload.content;
		const msg = payload?.message as Record<string, unknown> | undefined;
		if (typeof msg?.content === 'string') return msg.content;
	} catch {
		/* non-JSON line */
	}
	return '';
}

export function extractMuseReplyText(stdout: string): string {
	const raw = stdout.trim();
	if (!raw) return '';
	const lines = raw.split(/\r?\n/).filter(Boolean);
	const isJsonl = lines.length > 1 && lines.every((l) => l.trim().startsWith('{'));
	if (!isJsonl) return raw;
	const parts = lines.map(extractEventText).filter(Boolean);
	return parts.length ? parts[parts.length - 1] : raw;
}

export function decodeMuseReply(request: FactoryRunModelRequest, stdout: string): unknown {
	return decodeGeminiReply(request, extractMuseReplyText(stdout));
}

export function hasJsonAnswer(stdout: string): boolean {
	const text = extractMuseReplyText(stdout).trim();
	return Boolean(text && text.includes('{') && text.includes('}') && !PROVIDER_DOWN_STREAM_RE.test(text));
}

export function bufferText(value: unknown): string {
	if (typeof value === 'string') return value;
	if (Buffer.isBuffer(value)) return value.toString('utf8');
	return '';
}

export function scrubMuseStderrTail(stderr: string): string {
	const lines = stderr
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean)
		.slice(-3);
	if (!lines.length) return '';
	return lines.join(' | ').replace(SECRET_SCRUB_RE, '[redacted]').slice(0, 300);
}
