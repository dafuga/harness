// @harness-uid u_kw7hf3onif
import { cliUsage } from './factoryRunUsage';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type { FactoryRunModelRequest } from './factoryRun.types';

export const HAIKU = 'claude-haiku-5-5';
const CLAUDE_MODEL_RE = /^claude-(?:haiku|sonnet|opus)-[\w.-]+$/i;

export function isClaudeModel(model: string): boolean {
	return CLAUDE_MODEL_RE.test(model);
}
const env = {
	NODE_OPTIONS: undefined,
	NODE_PATH: undefined,
	BUN_OPTIONS: undefined,
	ANTHROPIC_API_KEY: undefined,
	ANTHROPIC_BASE_URL: undefined,
	ANTHROPIC_AUTH_TOKEN: undefined,
	CLAUDE_CODE_OAUTH_TOKEN: undefined
};

function fail(code: string, message: string): never {
	throw Object.assign(new Error(code + ': ' + message), { code });
}

function subscribed(output: string) {
	try {
		const status = JSON.parse(output);
		return (
			status.loggedIn === true &&
			status.authMethod === 'claude.ai' &&
			status.apiProvider === 'firstParty' &&
			!status.apiKeySource &&
			['pro', 'max', 'team', 'enterprise'].includes(status.subscriptionType)
		);
	} catch {
		return false;
	}
}

function message(prompt: string, images: readonly string[]) {
	const content = [
		{ type: 'text', text: prompt },
		...images.map((data) => ({
			type: 'image',
			source: { type: 'base64', media_type: 'image/png', data }
		}))
	];
	return JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n';
}

/** Claude Code requires stream-json output with stream-json input; keep the final result event. */
function resultEvent(stdout: string): string {
	const lines = stdout.trim().split('\n').reverse();
	return lines.find((line) => /^\{.*"type":"result"/.test(line.trim())) ?? stdout;
}

function decode(request: FactoryRunModelRequest, output: string) {
	try {
		const reply = JSON.parse(output);
		if (
			reply.type === 'result' &&
			reply.subtype === 'success' &&
			reply.is_error === false &&
			typeof reply.result === 'string' &&
			reply.result.trim()
		) {
			const value = request.outputMode === 'text' ? reply.result : JSON.parse(reply.result);
			return request.schema.parse(value);
		}
	} catch {
		/* Output and schema errors may contain private material. */
	}
	return fail('E_MODEL_OUTPUT', 'Invalid Claude Code factory response.');
}

function checkClaudeResult(
	result: { code: number | null; stderr: string | Buffer } | undefined,
	output: string
): void {
	if (!result) fail('E_MODEL_EXEC', 'Claude Code unavailable.');
	if (result.code === 0 && !/"is_error"\s*:\s*true/.test(output)) return;
	const combined = output + ' ' + String(result.stderr);
	if (
		/(?:usage|weekly|rate|session|credit)[ _-]*limit|hit your limit|out of.*usage/i.test(combined)
	)
		fail('E_MODEL_LIMIT', 'Claude subscription usage limit reached.');
	fail('E_MODEL_EXEC', 'Claude Code subscription request failed.');
}

export async function claudeSubscription(
	cwd: string,
	request: FactoryRunModelRequest & { images?: readonly string[] },
	prompt: string
) {
	const command = new BoundedCommandAdapter();
	const login = await command
		.run('claude', ['auth', 'status', '--json'], { cwd, env, timeoutMs: 10000 })
		.catch(() => undefined);
	if (login?.code !== 0 || !subscribed(login.stdout.toString('utf8')))
		return fail('E_MODEL_AUTH', 'Sign in to a Claude Code subscription.');
	const claudeModel = isClaudeModel(request.model) ? request.model : HAIKU;
	const args = [
		'-p',
		'--model',
		claudeModel,
		'--input-format',
		'stream-json',
		'--output-format',
		'stream-json',
		'--verbose',
		'--setting-sources',
		'',
		'--tools',
		'',
		'--strict-mcp-config',
		'--disable-slash-commands',
		'--no-session-persistence'
	];
	const result = await command
		.run('claude', args, {
			cwd,
			env,
			input: message(prompt, request.images ?? []),
			timeoutMs: 300000
		})
		.catch(() => undefined);
	const output = result ? resultEvent(result.stdout.toString('utf8')) : '';
	if (result) request.onUsage?.(claudeModel, cliUsage('claude', output));
	checkClaudeResult(result, output);
	return { model: claudeModel, costUsd: 0, data: decode(request, output) };
}
