// @harness-uid u_kw7hf3onif
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type { FactoryRunModelRequest } from './factoryRun.types';
import { withHydrogenSlot } from './factoryRunMuseLimiter';
import { cliUsage } from './factoryRunUsage';

const GEMINI_MODEL_RE = /^gemini-4-(?:hydrogen|neon)(?:-(?:low|medium|high|xhigh))?$/;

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

function fillKey(rec: Record<string, unknown>, key: string, propType?: string): unknown {
	if (key in rec) return rec[key];
	if (propType === 'object') return rec;
	if (propType === 'array') return [rec];
	return JSON.stringify(rec);
}

function coerceTopLevelKeys(request: FactoryRunModelRequest, candidate: unknown): unknown {
	if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return candidate;
	const schemaObj = z.toJSONSchema(request.schema, { io: 'input', unrepresentable: 'any' }) as {
		required?: string[];
		properties?: Record<string, { type?: string }>;
	};
	const reqKeys = schemaObj.required ?? [];
	const rec = candidate as Record<string, unknown>;
	if (!reqKeys.length || reqKeys.every((k) => k in rec)) return rec;
	return Object.fromEntries(
		reqKeys.map((k) => [k, fillKey(rec, k, schemaObj.properties?.[k]?.type)])
	);
}

/** A required value may arrive as a JSON string (e.g. "factory.json string"); parse it, then let the schema validate the parsed value. */
function unwrapStringValues(request: FactoryRunModelRequest, candidate: unknown): unknown {
	if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return candidate;
	const schemaObj = z.toJSONSchema(request.schema, { io: 'input', unrepresentable: 'any' }) as {
		required?: string[];
	};
	const rec = candidate as Record<string, unknown>;
	const entries = (schemaObj.required ?? []).flatMap((key) => {
		const value = rec[key];
		if (typeof value !== 'string') return [];
		try {
			return [[key, JSON.parse(value.trim())] as const];
		} catch {
			return [];
		}
	});
	return entries.length ? { ...rec, ...Object.fromEntries(entries) } : candidate;
}

export function decodeGeminiReply(request: FactoryRunModelRequest, stdout: string): unknown {
	const text = extractReplyText(stdout);
	if (request.outputMode === 'text') return request.schema.parse(text.trim());
	const parsed = parseJsonCandidate(text);
	const direct = request.schema.safeParse(parsed);
	if (direct.success) return direct.data;
	const unwrapped = unwrapStringValues(request, parsed);
	const unwrappedDirect = request.schema.safeParse(unwrapped);
	if (unwrappedDirect.success) return unwrappedDirect.data;
	const coerced = request.schema.safeParse(coerceTopLevelKeys(request, unwrapped));
	if (coerced.success) return coerced.data;
	return fail('E_MODEL_OUTPUT', 'Invalid Gemini factory response.');
}

function buildPrompt(request: FactoryRunModelRequest, prompt: string, retryNote = ''): string {
	const hasImages = Boolean(request.imagePaths?.length);
	const guard = hasImages
		? 'You MUST call read_file on EVERY attached screenshot image path listed below to inspect the actual pixels before judging. Do NOT read, edit, or inspect any other files. Return ONLY the required JSON object.'
		: 'Do NOT call any tools or inspect the filesystem. Binary PNG fields are omitted in text mode: verify completeness and accuracy from the supplied DOM inventory, dimensions, sections, crops, and plan text, and return ONLY the required JSON object.';
	return [guard, scrubBase64Png(prompt), retryNote].filter(Boolean).join('\n\n');
}

export function resolveAgyBinary(homeDir = homedir()): string {
	const localBin = join(homeDir, '.local', 'bin', 'agy');
	try {
		accessSync(localBin, constants.X_OK);
		return localBin;
	} catch {
		return 'agy';
	}
}

export function agyTimeoutMs(stepId?: string): number {
	return stepId === 'code-part' ? 600_000 : 240_000;
}

function classifyAgyRunError(err: unknown, bin: string, timeoutMs: number): { isTimeout: boolean; message: string } {
	const rec = err as { code?: unknown; signal?: unknown; message?: unknown } | undefined;
	const code = typeof rec?.code === 'string' ? rec.code : '';
	const msg = err instanceof Error ? err.message : String(err ?? '');
	if (code === 'ETIMEDOUT' || /timed?\s*out/i.test(msg)) {
		return { isTimeout: true, message: `Antigravity CLI (agy) timed out after ${Math.round(timeoutMs / 1000)}s.` };
	}
	if (code === 'ENOENT' || /ENOENT|not found/i.test(msg)) {
		return { isTimeout: false, message: `Antigravity CLI (agy) not found (binary=${bin}, checked ~/.local/bin/agy and PATH).` };
	}
	if (typeof rec?.signal === 'string' && rec.signal) {
		return { isTimeout: false, message: `Antigravity CLI (agy) exited by signal ${rec.signal}.` };
	}
	return { isTimeout: false, message: `Antigravity CLI (agy) failed (${code || 'exec'}): ${msg.slice(0, 200) || 'unknown error'}.` };
}

async function runAgy(
	cwd: string,
	agyModel: string,
	prompt: string,
	imagePaths: readonly string[] = [],
	stepId?: string
) {
	const command = new BoundedCommandAdapter();
	const bin = resolveAgyBinary();
	const timeoutMs = agyTimeoutMs(stepId);
	const imageDirs = [...new Set(imagePaths.map((p) => dirname(p)))];
	const args = [
		'--model', agyModel, '--output-format', 'json', '--disable-slash-commands',
		'--settings', '{"useG1Credits":false}',
		...imageDirs.flatMap((dir) => ['--add-dir', dir]),
		'--print', prompt
	];
	let result: Awaited<ReturnType<BoundedCommandAdapter['run']>> | undefined;
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			result = await withHydrogenSlot(undefined, () =>
				command.run(bin, args, { cwd, env, timeoutMs, maxBuffer: 16 * 1024 * 1024 })
			);
			break;
		} catch (err) {
			const info = classifyAgyRunError(err, bin, timeoutMs);
			if (info.isTimeout && attempt === 0) continue;
			return fail('E_MODEL_EXEC', info.message);
		}
	}
	if (!result) return fail('E_MODEL_EXEC', `Antigravity CLI (agy) failed with empty result (binary=${bin}).`);
	const output = result.stdout.toString('utf8');
	if (result.code !== 0) {
		const combined = (output + ' ' + String(result.stderr ?? '')).trim();
		if (/quota|rate|credit|limit/i.test(combined))
			return fail('E_MODEL_LIMIT', 'Gemini subscription usage limit reached.');
		if (/timed?\s*out/i.test(combined))
			return fail('E_MODEL_EXEC', `Antigravity CLI (agy) timed out after ${Math.round(timeoutMs / 1000)}s.`);
		return fail('E_MODEL_EXEC', `Antigravity CLI (agy) exited with code ${result.code}: ${combined.slice(0, 200) || 'no stderr'}.`);
	}
	return output;
}

export async function geminiSubscription(
	cwd: string,
	request: FactoryRunModelRequest,
	prompt: string
) {
	const agyModel = agyModelName(request.model, request.effort);
	const firstOutput = await runAgy(cwd, agyModel, buildPrompt(request, prompt), request.imagePaths, request.stepId);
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
			),
			request.imagePaths,
			request.stepId
		);
		request.onUsage?.(agyModel, cliUsage('gemini', retryOutput));
		return { model: agyModel, costUsd: 0, data: decodeGeminiReply(request, retryOutput) };
	}
}
