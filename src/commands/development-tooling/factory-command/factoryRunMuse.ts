// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type { FactoryRunModelRequest } from './factoryRun.types';
import { decodeGeminiReply } from './factoryRunGemini';

const MUSE_MODEL_RE = /^muse-ember-[\w.-]+$/i;
const VALID_EFFORTS = new Set([
	'none',
	'minimal',
	'low',
	'medium',
	'high',
	'xhigh',
	'max',
	'ultra'
]);

export const MUSE_ENV = {
	NODE_OPTIONS: undefined,
	NODE_PATH: undefined,
	BUN_OPTIONS: undefined,
	META_API_KEY: undefined
};

function fail(code: string, message: string): never {
	throw Object.assign(new Error(`${code}: ${message}`), { code });
}

export function isMuseModel(model: string): boolean {
	return MUSE_MODEL_RE.test(model);
}

export function museReasoningEffort(effort = 'medium'): string {
	return VALID_EFFORTS.has(effort) ? effort : 'medium';
}

export function museExecArgs(model: string, effort: string, promptFile: string): string[] {
	return [
		'exec',
		'--model',
		model,
		'--preset',
		'empty',
		'--reasoning-effort',
		museReasoningEffort(effort),
		'--prompt-file',
		promptFile
	];
}

function scrubBase64Png(text: string): string {
	return text.replace(/iVBORw0KGgo[A-Za-z0-9+/=]{200,}/g, '[png-base64-omitted]');
}

function buildMusePrompt(prompt: string, retryNote = ''): string {
	const guard =
		'Do NOT call any tools or inspect the filesystem. Binary PNG fields are omitted in text mode: verify completeness and accuracy from the supplied DOM inventory, dimensions, sections, crops, and plan text, and return ONLY the required JSON object.';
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
	const text = extractMuseReplyText(stdout);
	return decodeGeminiReply(request, text);
}

async function runMuse(cwd: string, model: string, effort: string, prompt: string) {
	const promptFile = join(cwd, 'muse-prompt.txt');
	await writeFile(promptFile, prompt, 'utf8');
	const command = new BoundedCommandAdapter();
	const args = museExecArgs(model, effort, promptFile);
	const result = await command
		.run('muse', args, { cwd, env: MUSE_ENV, timeoutMs: 240_000, maxBuffer: 16 * 1024 * 1024 })
		.catch(() => undefined);
	if (!result) return fail('E_MODEL_EXEC', 'Muse CLI (muse) unavailable.');
	const output = result.stdout.toString('utf8');
	if (result.code !== 0) {
		const combined = output + ' ' + String(result.stderr ?? '');
		if (/quota|rate|credit|limit|billing/i.test(combined))
			return fail('E_MODEL_LIMIT', 'Muse subscription usage limit reached.');
		return fail('E_MODEL_EXEC', 'Muse subscription request failed.');
	}
	return output;
}

export async function museSubscription(
	cwd: string,
	request: FactoryRunModelRequest,
	prompt: string
) {
	const model = request.model;
	const effort = museReasoningEffort(request.effort);
	const firstOutput = await runMuse(cwd, model, effort, buildMusePrompt(prompt));
	try {
		return { model, costUsd: 0, data: decodeMuseReply(request, firstOutput) };
	} catch {
		const retryOutput = await runMuse(
			cwd,
			model,
			effort,
			buildMusePrompt(
				prompt,
				'Previous output failed JSON schema validation. Return ONLY a valid JSON object matching the exact top-level schema keys.'
			)
		);
		return { model, costUsd: 0, data: decodeMuseReply(request, retryOutput) };
	}
}

// Only retry a caller's explicit schema rejection. Never replay the step or its host actions.
export async function withMuseSchemaRetry<T>(
	model: string,
	text: boolean,
	prompt: string,
	call: (input: string) => Promise<T>
): Promise<T> {
	try {
		return await call(prompt);
	} catch (error) {
		if (text || !isMuseModel(model)) throw error;
		if ((error as { code?: string } | null)?.code !== 'E_MUSE_BAD_OUTPUT') throw error;
		return call(
			prompt + '\nReturn only valid JSON matching the requested schema. Do not use code fences.'
		);
	}
}
