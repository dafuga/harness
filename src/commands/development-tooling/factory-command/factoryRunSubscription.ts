// @harness-uid u_kw7hf3onif
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type * as Run from './factoryRun.types';
import type { FactorySubscriptionRequest } from './factoryRunModel.types';

export const LUNA = 'gpt-6-luna';
const TERRA = 'gpt-6.1-terra';

export function modelError(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function subscriptionInput(request: Run.FactoryRunModelRequest) {
	const format =
		request.outputMode === 'text'
			? 'Return raw text only.'
			: 'Return only JSON matching this schema: ' +
				JSON.stringify(z.toJSONSchema(request.schema, { io: 'input', unrepresentable: 'any' }));
	return [request.systemPrompt, request.prompt, format].filter(Boolean).join('\n\n');
}

function subscriptionData(request: Run.FactoryRunModelRequest, output: string) {
	try {
		if (!output.trim()) throw new Error();
		return request.schema.parse(request.outputMode === 'text' ? output : JSON.parse(output));
	} catch {
		throw modelError('E_MODEL_OUTPUT', 'Codex returned an invalid factory response.');
	}
}

function subscriptionArgs(model: string, attachments: string[]) {
	const flags = ['exec', '--ephemeral', '--ignore-user-config', '--ignore-rules'];
	const sandbox = ['--skip-git-repo-check', '--sandbox', 'read-only'];
	const config = [
		'approval_policy="never"',
		'features.shell_tool=false',
		'model_provider="openai"',
		'forced_login_method="chatgpt"',
		`model_reasoning_effort="${model === TERRA ? 'low' : 'medium'}"`
	];
	const settings = config.flatMap((value) => ['-c', value]);
	return [...flags, ...sandbox, '-m', model, ...settings, ...attachments, '-'];
}

const unavailable =
	/model[^\n]{0,80}(?:unavailable|not (?:available|supported|found))|model_not_found/i;

async function imageArguments(cwd: string, images: readonly string[] = []) {
	const args: string[] = [];
	for (const [index, image] of images.entries()) {
		const path = join(cwd, `image-${index + 1}.png`);
		await writeFile(path, image, { encoding: 'base64', mode: 0o600, flag: 'wx' });
		args.push('-i', path);
	}
	return args;
}

// Never include child output, the prompt, file names or credentials in a receipt.
function failureReason(detail: string) {
	if (/context (?:length|window)|input too (?:large|long)|request too large|\b413\b/i.test(detail))
		return 'input limit';
	if (/unauthorized|authentication|forbidden|\b40[13]\b/i.test(detail)) return 'login rejected';
	if (/rate limit|usage limit|quota|\b429\b/i.test(detail)) return 'usage limit';
	if (/disconnected|connection|timed? out|stream closed|network|\b50[0234]\b/i.test(detail))
		return 'connection failure';
	if (/unexpected argument|invalid value|unknown option/i.test(detail))
		return 'CLI arguments rejected';
	return 'execution failed';
}

function failureDetail(stderr: string) {
	const lines = stderr.trim().split('\n').reverse();
	return lines.find((line) => /^error:/i.test(line)) ?? lines[0] ?? '';
}

function executionError(detail: string, input: string, count: number) {
	const bytes = Buffer.byteLength(input);
	return modelError(
		'E_MODEL_EXEC',
		`Codex ${failureReason(detail)} (${bytes} bytes, ${count} images).`
	);
}

async function subscriptionCall(cwd: string, request: FactorySubscriptionRequest) {
	const command = new BoundedCommandAdapter();
	const env = { NODE_OPTIONS: undefined, NODE_PATH: undefined, BUN_OPTIONS: undefined };
	const input = subscriptionInput(request);
	const attachments = await imageArguments(cwd, request.images);
	const imageCount = request.images?.length ?? 0;
	for (const model of request.model === TERRA ? [TERRA] : [LUNA, TERRA]) {
		const login = await command
			.run('codex', ['login', 'status'], { cwd, env, timeoutMs: 10000 })
			.catch(() => undefined);
		if (login?.code !== 0 || (login.stderr + login.stdout).trim() !== 'Logged in using ChatGPT')
			throw modelError('E_MODEL_AUTH', 'Factory calls require a ChatGPT login in Codex.');
		const result = await command
			.run('codex', subscriptionArgs(model, attachments), { cwd, env, input, timeoutMs: 300000 })
			.catch((err: unknown) => {
				throw executionError(err instanceof Error ? err.message : '', input, imageCount);
			});
		if (result.code === 0)
			return { model, costUsd: 0, data: subscriptionData(request, result.stdout.toString('utf8')) };
		const detail = failureDetail(result.stderr);
		if (model === TERRA || !unavailable.test(detail))
			throw executionError(detail, input, imageCount);
	}
	throw modelError('E_MODEL_EXEC', 'Codex subscription request failed.');
}

/** Legacy provider hints cannot select a paid transport. Keep project config out of the CLI. */
export function liveModelCaller(
	_cwd: string,
	_museAdapter?: Run.FactoryRunOptions['museAdapter']
): Run.FactoryRunModelCaller {
	return async (request: FactorySubscriptionRequest) => {
		const cwd = await mkdtemp(join(tmpdir(), 'factory-subscription-'));
		try {
			return await subscriptionCall(cwd, request);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	};
}
