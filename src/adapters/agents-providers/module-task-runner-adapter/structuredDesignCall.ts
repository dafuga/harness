// @harness-uid u_rw64iex44n
import type { DesignCall } from './structuredDesignCall.types';
// Structured call and measured usage parsing from cej0t1, commit 1deeff9a1. The caller supplies the design route.
import { z } from 'zod';
import { taskProcess } from './taskProcess';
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

/**
 * One structured answer from Claude. The call first waits for a resource reservation; its limit
 * starts when the model does, so a busy host delays a call without ending it.
 */
export async function structuredDesignCall(cwd: string, request: DesignCall) {
	const model = request.model;
	const limit = callLimit(request);
	try {
		const response = await taskProcess(designCommand(request), {
			provider: 'claude',
			model,
			intelligence: request.effort,
			cwd,
			prompt: designPrompt(request),
			signal: limit.signal,
			admission: { ...request.admission, admitted: limit.admitted }
		});
		if (response.stop === 'interrupted' && limit.passed())
			throw new Error(
				'Claude ran past the call limit (' + Math.round((request.limitMs ?? 0) / 1000) + ' s).'
			);
		if (response.stop) throw new Error('Claude session stopped (' + response.stop + ').');
		return readClaudeResult(response.stdout, model, response.code);
	} finally {
		limit.clear();
	}
}

/** The call's own limit: it starts at admission, when the caller's admission hooks are told too. */
function callLimit(request: DesignCall) {
	const asked = performance.now();
	const stop = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const admitted = () => {
		request.admission?.admitted?.();
		request.onAdmitted?.(performance.now() - asked);
		if (request.limitMs !== undefined) timer ??= setTimeout(() => stop.abort(), request.limitMs);
	};
	return {
		signal: request.signal ? AbortSignal.any([request.signal, stop.signal]) : stop.signal,
		admitted,
		passed: () => stop.signal.aborted,
		clear: () => clearTimeout(timer)
	};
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

function readClaudeResult(stdout: string, model: string, code: number) {
	const events = stdout.trim().split('\n').flatMap(parseEvent);
	const init = events.find(({ type, subtype }) => type === 'system' && subtype === 'init');
	const result = events.reverse().find(({ type }) => type === 'result');
	if (code !== 0 || !result || result.is_error || result.structured_output === undefined)
		throw new Error(
			'Claude did not produce a structured result (' + failureReason(code, result) + ').'
		);
	const reported = confirmedModel(init?.model, result.modelUsage, model);
	if (result.total_cost_usd === undefined) throw new Error('Claude did not report session cost.');
	return {
		model: reported,
		costUsd: result.total_cost_usd,
		data: result.structured_output,
		sessionId: result.session_id ?? init?.session_id,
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
