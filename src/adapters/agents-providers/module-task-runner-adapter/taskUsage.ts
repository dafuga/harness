// @harness-uid u_oasyrh3ely
import type { TaskPublicEvent } from '../ModuleTaskRunnerAdapter.types';
import type { TaskUsage } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
const number = (value: unknown): number | null =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
/** Codex and Gemini input include cached tokens; Claude input excludes cache reads and writes. */
export function taskUsage(
	provider: 'claude' | 'codex' | 'gemini',
	events: TaskPublicEvent[]
): TaskUsage {
	const terminalType = provider === 'codex' ? 'turn.completed' : 'result';
	const result = [...events].reverse().find((e) => e.type === terminalType) ?? { type: '' };
	const usage = result.usage ?? result.geminiResult?.usage ?? {};
	const raw = number(usage.input_tokens);
	const read = firstNumber(usage, [
		'cached_input_tokens',
		'cache_read_input_tokens',
		'cache_read_tokens'
	]);
	const write = firstNumber(usage, ['cache_creation_input_tokens', 'cache_creation_tokens']);
	const creation = usage.cache_creation as Record<string, unknown> | undefined;
	const long = number(creation?.ephemeral_1h_input_tokens ?? usage.cache_creation_12h_tokens);
	return {
		inputTokens: totalInput(provider, raw, read, write),
		outputTokens: number(usage.output_tokens),
		cacheReadTokens: read,
		cacheWriteTokens: write,
		cacheWriteLongTokens: long,
		reportedCostUsd: number(result.total_cost_usd),
		reasoningTokens: firstNumber(usage, [
			'reasoning_tokens',
			'reasoning_output_tokens',
			'thinking_tokens'
		])
	};
}
function firstNumber(usage: Record<string, unknown>, keys: readonly string[]): number | null {
	for (const key of keys) {
		const parsed = number(usage[key]);
		if (parsed !== null) return parsed;
	}
	return null;
}
function totalInput(
	provider: string,
	raw: number | null,
	read: number | null,
	write: number | null
) {
	if (provider === 'codex' || provider === 'gemini') return raw;
	if ([raw, read, write].some((n) => n === null)) return null;
	return raw! + read! + write!;
}
