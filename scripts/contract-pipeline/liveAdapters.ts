// @harness-uid u_h2cj5iwl23
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import { taskProcess } from '../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess';
import type { ModelRequest, ModelResult, PipelineAdapters, Stage } from './pipeline.types';

const exec = promisify(execFile);
const tokenCount = z.number().int().nonnegative();
const claudeEvent = z.object({
	type: z.string(),
	session_id: z.uuid().optional(),
	subtype: z.string().optional(),
	model: z.string().optional(),
	is_error: z.boolean().optional(),
	structured_output: z.unknown().optional(),
	modelUsage: z.record(z.string(), z.unknown()).optional(),
	total_cost_usd: z.number().nonnegative().optional(),
	usage: z
		.object({
			input_tokens: tokenCount,
			output_tokens: tokenCount,
			cache_creation_input_tokens: tokenCount.optional(),
			cache_read_input_tokens: tokenCount.optional(),
			cache_creation: z
				.object({
					ephemeral_5m_input_tokens: tokenCount.optional(),
					ephemeral_1h_input_tokens: tokenCount.optional()
				})
				.optional()
		})
		.optional(),
	result: z.string().optional(),
	errors: z.array(z.string()).optional()
});

export function expectedModel(stage: Stage): string {
	if (stage === 'build') return 'claude-haiku-5-5';
	return stage === 'audit' || stage === 'opus-review' ? 'claude-opus-5-5' : 'claude-sonnet-5-5';
}

export function matchesModel(reported: string | undefined, expected: string): boolean {
	return (
		reported === expected ||
		(reported?.startsWith(expected + '-') === true &&
			/^\d{8}$/.test(reported.slice(expected.length + 1)))
	);
}

export async function alertChiefOfStaff(
	cwd: string,
	item: string,
	message: string,
	signal: AbortSignal
): Promise<void> {
	try {
		await exec('tracker', ['alert', item, message], { cwd, signal, timeout: 20_000 });
	} catch {
		throw new Error('Tracker did not accept a Chief of Staff alert for ' + item);
	}
}

export function liveAdapters(cwd: string): PipelineAdapters {
	return {
		model: (request) => askClaude(cwd, request),
		async peer(item, message, signal) {
			try {
				await exec('tracker', ['alert', item, message, '--peer'], {
					cwd,
					signal,
					timeout: 20_000
				});
			} catch {
				throw new Error('Tracker did not accept a peer message for ' + item);
			}
		},
		report: console.log
	};
}

async function askClaude(cwd: string, request: ModelRequest): Promise<ModelResult> {
	const model = expectedModel(request.stage);
	const intelligence = request.effort ?? 'medium';
	const response = await taskProcess(
		[
			'claude',
			'-p',
			'--verbose',
			'--output-format',
			'stream-json',
			...(request.onOutput ? ['--include-partial-messages'] : []),
			'--model',
			model,
			'--effort',
			intelligence,
			...sessionFlags(request),
			'--strict-mcp-config',
			...(request.readOnlyDir
				? ['--tools', 'Read', '--allowedTools', 'Read', '--add-dir', request.readOnlyDir]
				: ['--tools', '']),
			'--setting-sources',
			'',
			'--settings',
			sessionSettings(request),
			...(request.sharedPromptFile
				? ['--system-prompt-file', request.sharedPromptFile]
				: [
						'--system-prompt',
						'You are a Harness contract specialist. Return only the requested structured result.'
					]),
			'--max-turns',
			request.readOnlyDir ? '12' : '3',
			'--max-budget-usd',
			String(request.budget),
			'--json-schema',
			JSON.stringify(z.toJSONSchema(request.schema, { io: 'input', target: 'draft-07' }))
		],
		{
			provider: 'claude',
			model,
			intelligence,
			cwd,
			prompt: request.prompt,
			signal: request.signal,
			onOutput: request.onOutput
		}
	);
	if (response.stop) throw new Error('Claude session stopped (' + response.stop + ').');
	const result = readClaudeResult(response.stdout, model, response.code);
	if (request.resume && result.sessionId !== request.resume)
		throw new Error('Claude Code did not resume the requested Sonnet session.');
	return result;
}

function sessionFlags(request: ModelRequest): string[] {
	if (request.stage === 'write') return [];
	if (request.stage === 'opus-review') return request.resume ? ['--resume', request.resume] : [];
	if (request.stage === 'self-review' && request.resume) return ['--resume', request.resume];
	return ['--no-session-persistence'];
}

function sessionSettings(request: ModelRequest): string {
	const env: Record<string, string> = request.sharedPromptFile
		? { CLAUDE_CODE_PROMPT_CACHE_TTL: '5m' }
		: { DISABLE_PROMPT_CACHING: '1' };
	return JSON.stringify({ disableAllHooks: true, autoMemoryEnabled: false, env });
}

function readClaudeResult(stdout: string, model: string, code: number): ModelResult {
	const events = stdout.trim().split('\n').flatMap(parseEvent);
	const init = events.find(({ type, subtype }) => type === 'system' && subtype === 'init');
	const result = events.reverse().find(({ type }) => type === 'result');
	if (code !== 0 || !result || result.is_error || result.structured_output === undefined)
		throw new Error(
			'Claude did not produce a structured result (' + failureReason(code, result) + ').'
		);
	const reported = init?.model;
	if (
		!reported ||
		!matchesModel(reported, model) ||
		Object.keys(result.modelUsage ?? {}).some((used) => !matchesModel(used, model))
	)
		throw new Error('Claude ran a different model.');
	if (result.total_cost_usd === undefined) throw new Error('Claude did not report session cost.');
	return {
		model: reported,
		costUsd: result.total_cost_usd,
		data: result.structured_output,
		sessionId: result.session_id ?? init.session_id,
		usage: result.usage
	};
}

function parseEvent(line: string) {
	try {
		const parsed = claudeEvent.safeParse(JSON.parse(line));
		return parsed.success ? [parsed.data] : [];
	} catch {
		return [];
	}
}

function failureReason(code: number, event?: z.infer<typeof claudeEvent>): string {
	const message = [event?.result, ...(event?.errors ?? [])].join('\n');
	const known = [
		[/not logged in|authentication|oauth token/i, 'authentication'],
		[/rate limit|usage limit|out of credits/i, 'provider limit'],
		[/invalid.*schema|schema.*invalid|schema.*too/i, 'invalid structured schema'],
		[/model.*not found|does not exist|not have access/i, 'model unavailable']
	] as const;
	const category = known.find(([pattern]) => pattern.test(message))?.[1];
	const subtype = event?.subtype;
	return category ?? (subtype && /^error_[a-z_]{1,40}$/.test(subtype) ? subtype : 'exit ' + code);
}
