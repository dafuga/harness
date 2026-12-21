import { z } from 'zod';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type * as Run from './factoryRun.types';
import { codexMessage } from './factoryRunUsage';

export const LUNA = 'gpt-6-luna';
const TERRA = 'gpt-6.1-terra';

export function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

export function subscriptionInput(request: Run.FactoryRunModelRequest) {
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
		throw coded('E_MODEL_OUTPUT', 'Codex returned an invalid factory response.');
	}
}

function subscriptionArgs(model: string) {
	const flags = ['exec', '--json', '--ephemeral', '--ignore-user-config', '--ignore-rules'];
	const sandbox = ['--skip-git-repo-check', '--sandbox', 'read-only'];
	const config = [
		'approval_policy="never"',
		'features.shell_tool=false',
		'model_provider="openai"',
		'forced_login_method="chatgpt"',
		`model_reasoning_effort="${model === TERRA ? 'low' : 'medium'}"`
	];
	const settings = config.flatMap((value) => ['-c', value]);
	return [...flags, ...sandbox, '-m', model, ...settings, '-'];
}

const unavailable =
	/model[^\n]{0,80}(?:unavailable|not (?:available|supported|found))|model_not_found/i;

export async function subscriptionCall(cwd: string, request: Run.FactoryRunModelRequest) {
	const command = new BoundedCommandAdapter();
	const env = { NODE_OPTIONS: undefined, NODE_PATH: undefined, BUN_OPTIONS: undefined };
	const input = subscriptionInput(request);
	for (const model of request.model === TERRA ? [TERRA] : [LUNA, TERRA]) {
		const login = await command
			.run('codex', ['login', 'status'], { cwd, env, timeoutMs: 10000 })
			.catch(() => undefined);
		if (login?.code !== 0 || (login.stderr + login.stdout).trim() !== 'Logged in using ChatGPT')
			throw coded('E_MODEL_AUTH', 'Factory calls require a ChatGPT login in Codex.');
		const result = await command
			.run('codex', subscriptionArgs(model), { cwd, env, input, timeoutMs: 300000 })
			.catch(() => undefined);
		const message = codexMessage(request, model, result);
		if (result?.code === 0) return { model, costUsd: 0, data: subscriptionData(request, message) };
		if (!result || !unavailable.test(result.stderr)) break;
	}
	throw coded('E_MODEL_EXEC', 'Codex subscription request failed.');
}
