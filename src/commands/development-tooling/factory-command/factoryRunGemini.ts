// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type { FactoryRunModelRequest } from './factoryRun.types';
import { cliUsage } from './factoryRunUsage';

const GEMINI_MODEL_RE = /^gemini-(?:4-(?:hydrogen|neon)|helium)(?:-(?:low|medium|high|xhigh))?$/;

const env = {
	NODE_OPTIONS: undefined,
	NODE_PATH: undefined,
	BUN_OPTIONS: undefined,
	GEMINI_API_KEY: undefined,
	GOOGLE_API_KEY: undefined
};

function fail(code: string, message: string): never {
	throw Object.assign(new Error(`${code}: ${message}`), { code });
}

export function isGeminiModel(model: string): boolean {
	return GEMINI_MODEL_RE.test(model);
}

export function agyModelName(model: string, effort = 'medium'): string {
	if (/-(?:low|medium|high|xhigh)$/.test(model)) return model;
	const clean = ['low', 'medium', 'high', 'xhigh'].includes(effort) ? effort : 'medium';
	return `${model}-${clean}`;
}

function scrubBase64Png(text: string): string {
	return text.replace(/iVBORw0KGgo[A-Za-z0-9+/=]{200,}/g, '[png-base64-omitted]');
}

function extractReplyText(stdout: string): string {
	const raw = stdout.trim();
	try {
		const outer = JSON.parse(raw);
		if (typeof outer?.result === 'string') return outer.result;
		if (outer?.structured_output !== undefined) return JSON.stringify(outer.structured_output);
		if (typeof outer?.response === 'string') return outer.response;
	} catch {
		/* fall back to raw stdout */
	}
	return raw;
}

function parseJsonCandidate(text: string): unknown {
	const trimmed = text.trim();
	const fenced = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed);
	const candidate = fenced ? fenced[1].trim() : trimmed;
	try {
		return JSON.parse(candidate);
	} catch {
		const start = candidate.indexOf('{');
		const end = candidate.lastIndexOf('}');
		if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
		return fail('E_MODEL_OUTPUT', 'Gemini returned non-JSON factory output.');
	}
}

function fillKey(rec: Record<string, unknown>, propType?: string): unknown {
	if (propType === 'object') return rec;
	if (propType === 'array') return [rec];
	return JSON.stringify(rec);
}

function decodeContainer(value: unknown, type?: string): unknown {
	if (typeof value !== 'string' || (type !== 'object' && type !== 'array')) return value;
	try {
		return JSON.parse(value);
	} catch {
		return value;
	}
}

function coerceTopLevelKeys(request: FactoryRunModelRequest, candidate: unknown): unknown {
	if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return candidate;
	const schemaObj = z.toJSONSchema(request.schema, { io: 'input', unrepresentable: 'any' }) as {
		required?: string[];
		properties?: Record<string, { type?: string }>;
	};
	const reqKeys = schemaObj.required ?? [];
	const rec = candidate as Record<string, unknown>;
	if (!reqKeys.length) return rec;
	const complete = reqKeys.every((key) => Object.hasOwn(rec, key));
	const entries = reqKeys.map((key) => {
		const type = schemaObj.properties?.[key]?.type;
		const value = Object.hasOwn(rec, key) ? decodeContainer(rec[key], type) : fillKey(rec, type);
		return [key, value];
	});
	const fields = Object.fromEntries(entries);
	return complete ? { ...rec, ...fields } : fields;
}

export function decodeGeminiReply(request: FactoryRunModelRequest, stdout: string): unknown {
	const text = extractReplyText(stdout);
	if (request.outputMode === 'text') return request.schema.parse(text.trim());
	const parsed = parseJsonCandidate(text);
	const direct = request.schema.safeParse(parsed);
	if (direct.success) return direct.data;
	const coerced = request.schema.safeParse(coerceTopLevelKeys(request, parsed));
	if (coerced.success) return coerced.data;
	const issues = coerced.error.issues
		.slice(0, 3)
		.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.code}`)
		.join('; ');
	return fail('E_MODEL_OUTPUT', `Invalid Gemini factory response (${issues}).`);
}

function buildPrompt(request: FactoryRunModelRequest, prompt: string, retryNote = ''): string {
	const guard =
		'Do NOT call any tools or inspect the filesystem. Binary PNG fields are omitted in text mode: verify completeness and accuracy from the supplied DOM inventory, dimensions, sections, crops, and plan text, and return ONLY the required JSON object.';
	return [guard, scrubBase64Png(prompt), retryNote].filter(Boolean).join('\n\n');
}

async function runAgy(cwd: string, agyModel: string, prompt: string) {
	const command = new BoundedCommandAdapter();
	const args = [
		'--model',
		agyModel,
		'--output-format',
		'json',
		'--disable-slash-commands',
		'--settings',
		'{"useG1Credits":false}',
		'--print',
		prompt
	];
	const result = await command
		.run('agy', args, { cwd, env, timeoutMs: 240_000, maxBuffer: 16 * 1024 * 1024 })
		.catch(() => undefined);
	if (!result) return fail('E_MODEL_EXEC', 'Antigravity CLI (agy) unavailable.');
	const output = result.stdout.toString('utf8');
	if (result.code !== 0) {
		const combined = output + ' ' + String(result.stderr ?? '');
		if (/quota|rate|credit|limit/i.test(combined))
			return fail('E_MODEL_LIMIT', 'Gemini subscription usage limit reached.');
		return fail('E_MODEL_EXEC', 'Gemini subscription request failed.');
	}
	return output;
}

export async function geminiSubscription(
	cwd: string,
	request: FactoryRunModelRequest,
	prompt: string
) {
	const agyModel = agyModelName(request.model, request.effort);
	const firstOutput = await runAgy(cwd, agyModel, buildPrompt(request, prompt));
	request.onUsage?.(agyModel, cliUsage('gemini', firstOutput));
	try {
		return { model: agyModel, costUsd: 0, data: decodeGeminiReply(request, firstOutput) };
	} catch {
		const retryOutput = await runAgy(
			cwd,
			agyModel,
			buildPrompt(
				request,
				prompt,
				'Previous output failed JSON schema validation. Return ONLY a valid JSON object matching the exact top-level schema keys.'
			)
		);
		request.onUsage?.(agyModel, cliUsage('gemini', retryOutput));
		return { model: agyModel, costUsd: 0, data: decodeGeminiReply(request, retryOutput) };
	}
}
