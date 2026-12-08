// @harness-uid u_rw64iex44n
import type { DesignCall } from './structuredDesignCall.types';
// Structured call and measured usage parsing from cej0t1, commit 1deeff9a1. The caller supplies the design route.
import { z } from 'zod';
import {
	antigravityCommand,
	antigravityModel,
	knownDesignFailureReason,
	prepareAntigravityPrompt,
	readAntigravityResult
} from './antigravityDesignCall';
import { pastCallLimit, thoughtTokens } from './callProgress';
import { modelOnlyReservation } from './sessionPolicy';
import { taskProcess } from './taskProcess';
import type { TaskRunInput } from '../../../repositories/agents-providers/ModuleTaskRepository.types';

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

export function matchesModel(reported: string | undefined, expected: string): boolean {
	return (
		reported === expected ||
		(reported?.startsWith(expected + '-') === true &&
			/^\d{8}$/.test(reported.slice(expected.length + 1)))
	);
}

const usesAntigravity = (request: DesignCall) =>
	request.cli === 'gemini' || /^antigravity-/i.test(request.model);

async function prepareDesignRequest(cwd: string, request: DesignCall) {
	if (!usesAntigravity(request)) {
		return {
			isAntigravity: false,
			label: 'Claude',
			provider: 'claude' as const,
			model: request.model,
			command: designCommand(request),
			prompt: designPrompt(request),
			cleanup: async () => {}
		};
	}
	const model = antigravityModel(request);
	const prepared = await prepareAntigravityPrompt(cwd, request.prompt, request.images);
	return {
		isAntigravity: true,
		label: 'Antigravity',
		provider: 'gemini' as const,
		model,
		command: antigravityCommand(request, model),
		...prepared
	};
}

/** Structured answer from Claude or Antigravity (`agy`), waiting for a resource reservation first. */
export async function structuredDesignCall(cwd: string, rawRequest: DesignCall) {
	const request = /haiku/i.test(rawRequest.model) ? { ...rawRequest, effort: 'max' } : rawRequest;
	let [asked, limit] = [performance.now(), undefined as AbortSignal | undefined];
	const spec = await prepareDesignRequest(cwd, request);
	try {
		const input = {
			...{ provider: spec.provider, model: spec.model, intelligence: request.effort },
			...{ cwd, prompt: spec.prompt, waitTimeoutMs: request.waitTimeoutMs },
			signal: request.signal ?? new AbortController().signal
		};
		const started = (queued: TaskRunInput) => {
			request.onAdmitted?.(performance.now() - asked);
			if (request.limitMs === undefined) return queued;
			limit = AbortSignal.timeout(request.limitMs);
			return { ...queued, signal: AbortSignal.any([queued.signal, limit]) };
		};
		// The call runs no tool here: a small reservation, at the place in the queue it asked for.
		const reserve = { ...modelOnlyReservation, priority: request.priority };
		const response = await taskProcess(spec.command, input, started, reserve);
		if (response.stop === 'interrupted' && limit?.aborted)
			throw new Error(pastCallLimit(spec, request.limitMs, response));
		if (response.stop) throw new Error(`${spec.label} session stopped (${response.stop}).`);
		return spec.isAntigravity
			? readAntigravityResult(response.stdout, spec.model, response.code, matchesModel)
			: readClaudeResult(response.stdout, spec.model, response.code);
	} finally {
		await spec.cleanup();
	}
}

function designPrompt(request: DesignCall) {
	if (!request.images?.length) return request.prompt;
	const pictures = request.images.map((bytes) => ({
		type: 'image',
		source: {
			type: 'base64',
			media_type: bytes[0] === 0xff ? 'image/jpeg' : 'image/png',
			data: bytes.toString('base64')
		}
	}));
	const content = [{ type: 'text', text: request.prompt }, ...pictures];
	return JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n';
}

function claudeResultError(code: number, event?: z.infer<typeof claudeEvent>) {
	const spend = event?.total_cost_usd;
	return Object.assign(
		new Error('Claude did not produce a structured result (' + failureReason(code, event) + ').'),
		{
			...(typeof spend === 'number' && Number.isFinite(spend) ? { costUsd: spend } : {}),
			...(event?.subtype === 'error_max_budget_usd' ? { budgetExhausted: true } : {})
		}
	);
}

function readClaudeResult(stdout: string, model: string, code: number) {
	const events = stdout.trim().split('\n').flatMap(parseEvent);
	const init = events.find(({ type, subtype }) => type === 'system' && subtype === 'init');
	const result = events.reverse().find(({ type }) => type === 'result');
	if (code !== 0 || !result || result.is_error || result.structured_output === undefined)
		throw claudeResultError(code, result);
	const reported = confirmedModel(init?.model, result.modelUsage, model);
	if (result.total_cost_usd === undefined) throw new Error('Claude did not report session cost.');
	return {
		model: reported,
		costUsd: result.total_cost_usd,
		data: result.structured_output,
		sessionId: result.session_id ?? init?.session_id,
		...{ usage: result.usage, thoughtTokens: thoughtTokens(stdout) }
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
	const category = knownDesignFailureReason(message);
	const subtype = event?.subtype;
	return category ?? (subtype && /^error_[a-z_]{1,40}$/.test(subtype) ? subtype : 'exit ' + code);
}

function designCommand(request: DesignCall) {
	return [
		'claude',
		'-p',
		'--verbose',
		...(request.images?.length ? ['--input-format', 'stream-json'] : []),
		'--output-format',
		'stream-json',
		// The context meter reads usage from message_start; without it a long answer looks unmetered.
		'--include-partial-messages',
		'--model',
		request.model,
		'--effort',
		request.effort,
		'--no-session-persistence',
		'--strict-mcp-config',
		'--tools',
		'',
		'--setting-sources',
		'',
		'--settings',
		JSON.stringify({
			disableAllHooks: true,
			autoMemoryEnabled: false,
			env: { DISABLE_PROMPT_CACHING: '1' }
		}),
		'--system-prompt',
		'You review UI designs. Return only the requested structured result.',
		'--max-turns',
		'3',
		'--max-budget-usd',
		String(request.budget),
		'--json-schema',
		JSON.stringify(z.toJSONSchema(request.schema, { io: 'input', target: 'draft-07' }))
	];
}

function confirmedModel(
	reported: string | undefined,
	usage: Record<string, unknown> | undefined,
	model: string
) {
	if (
		!reported ||
		!matchesModel(reported, model) ||
		Object.keys(usage ?? {}).some((used) => !matchesModel(used, model))
	)
		throw new Error('Claude ran a different model.');
	return reported;
}
