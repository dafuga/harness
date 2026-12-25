// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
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

export function museExecArgs(
	model: string,
	effort: string,
	promptFile: string,
	imagePaths: readonly string[] = []
): string[] {
	const args = [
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
	for (const imagePath of imagePaths) args.push('--image', imagePath);
	return args;
}

function scrubBase64Png(text: string): string {
	return text.replace(/iVBORw0KGgo[A-Za-z0-9+/=]{200,}/g, '[png-base64-omitted]');
}

function buildMusePrompt(prompt: string, hasImages = false, retryNote = ''): string {
	const guard = hasImages
		? 'Do NOT call any tools or inspect the filesystem. The attached image(s) show the visual diff and/or approved prototype reference for the worst-scoring crops — inspect them carefully alongside the measured box deltas, dimensions, and CSS declarations, and return ONLY the required JSON object.'
		: 'Do NOT call any tools or inspect the filesystem. Binary PNG fields are omitted in text mode: verify completeness and accuracy from the supplied DOM inventory, dimensions, sections, crops, and plan text, and return ONLY the required JSON object.';
	return [guard, scrubBase64Png(prompt), retryNote].filter(Boolean).join('\n\n');
}

export async function prepareMuseImages(
	cwd: string,
	images?: readonly string[]
): Promise<string[]> {
	if (!images?.length) return [];
	const paths: string[] = [];
	for (const [index, entry] of images.slice(0, 4).entries()) {
		if (!entry) continue;
		if (existsSync(entry)) {
			paths.push(entry);
			continue;
		}
		if (entry.length > 64 && !entry.includes('/') && !entry.includes(' ')) {
			const file = join(cwd, `muse-image-${index}.png`);
			await writeFile(file, Buffer.from(entry, 'base64'));
			paths.push(file);
		}
	}
	return paths;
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

export function resolveMuseBinary(
	pathEnv: string | undefined = process.env.PATH,
	home: string = homedir()
): string {
	for (const dir of (pathEnv ?? '').split(delimiter).filter(Boolean)) {
		const candidate = join(dir, 'muse');
		if (existsSync(candidate)) return candidate;
	}
	const localBin = join(home, '.local', 'bin', 'muse');
	return existsSync(localBin) ? localBin : 'muse';
}

async function runMuse(
	cwd: string,
	opts: { model: string; effort: string; prompt: string; imagePaths: readonly string[] }
) {
	const promptFile = join(cwd, 'muse-prompt.txt');
	await writeFile(promptFile, opts.prompt, 'utf8');
	const command = new BoundedCommandAdapter();
	const args = museExecArgs(opts.model, opts.effort, promptFile, opts.imagePaths);
	const result = await command
		.run(resolveMuseBinary(), args, {
			cwd,
			env: MUSE_ENV,
			timeoutMs: 240_000,
			maxBuffer: 16 * 1024 * 1024
		})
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
	const imagePaths = await prepareMuseImages(cwd, request.images);
	const firstOutput = await runMuse(cwd, {
		model,
		effort,
		prompt: buildMusePrompt(prompt, imagePaths.length > 0),
		imagePaths
	});
	try {
		return { model, costUsd: 0, data: decodeMuseReply(request, firstOutput) };
	} catch {
		const retryOutput = await runMuse(cwd, {
			model,
			effort,
			prompt: buildMusePrompt(
				prompt,
				imagePaths.length > 0,
				'Previous output failed JSON schema validation. Return ONLY a valid JSON object matching the exact top-level schema keys.'
			),
			imagePaths
		});
		return { model, costUsd: 0, data: decodeMuseReply(request, retryOutput) };
	}
}
