// @harness-uid u_kw7hf3onif
import { taskUsage } from '../../../adapters/agents-providers/module-task-runner-adapter/taskUsage';
import type { FactoryRunModelRequest, FactoryRunTally } from './factoryRun.types';
import type { FactoryTokens, FactoryTokenReport, FactoryTokenCall } from './factoryRunModel.types';

function count(value: unknown) {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function counters(raw?: Partial<FactoryTokens>): FactoryTokens {
	const inputTokens = count(raw?.inputTokens);
	const cached = count(raw?.cachedInputTokens);
	return {
		inputTokens,
		cachedInputTokens:
			cached !== null && inputTokens !== null && cached > inputTokens ? null : cached,
		outputTokens: count(raw?.outputTokens)
	};
}
function event(line: string) {
	try {
		return JSON.parse(line);
	} catch {
		return null;
	}
}

/** Read terminal counters only. No response content or provider metadata enters usage. */
export function cliUsage(provider: 'codex' | 'claude' | 'gemini', stdout: string) {
	const rows = provider === 'claude' ? [event(stdout)] : stdout.trim().split('\n').map(event);
	const result =
		provider === 'codex'
			? rows.reverse().find((row) => row?.type === 'turn.completed')
			: rows.reverse().find((row) => row?.type === 'result' || row?.event === 'result');
	const usage = result?.result?.usage ?? result?.usage;
	const parsed = taskUsage(provider, [
		{ type: provider === 'codex' ? 'turn.completed' : 'result', usage }
	]);
	return counters({ ...parsed, cachedInputTokens: parsed.cacheReadTokens });
}

export function appendChildUsage(tally: FactoryRunTally, usage?: FactoryTokenReport) {
	if (usage?.calls.length) (tally.tokenCalls ??= []).push(...usage.calls);
}

export function codexMessage(
	request: FactoryRunModelRequest,
	model: string,
	result?: { stdout: Buffer }
) {
	const raw = result?.stdout.toString('utf8') ?? '';
	request.onUsage?.(model, cliUsage('codex', raw));
	const rows = raw.trim().split('\n').map(event);
	if (rows.at(-1)?.type !== 'turn.completed') return '';
	const answer = rows
		.reverse()
		.find(
			(row) =>
				row?.type === 'item.completed' &&
				row.item?.type === 'agent_message' &&
				row.item?.phase !== 'commentary'
		);
	return typeof answer?.item.text === 'string' ? answer.item.text : '';
}

export function usageRecorder(tally: FactoryRunTally, factory: string, stepId: string) {
	let seen = false;
	const report: NonNullable<FactoryRunModelRequest['onUsage']> = (model, usage) => {
		seen = true;
		(tally.tokenCalls ??= []).push({ factory, stepId, model, ...counters(usage) });
	};
	return {
		report,
		finish(model: string, usage?: FactoryTokens) {
			if (!seen) report(model, usage);
		}
	};
}

function total(calls: FactoryTokenCall[], key: keyof FactoryTokens) {
	let value: number | null = null;
	for (const row of calls) {
		const n = row[key];
		if (n !== null) value = (value ?? 0) + n;
	}
	return count(value);
}

/** Sum known counters across direct calls and nested live factories, including failures. */
export function tokenReport(calls: FactoryTokenCall[] = []): FactoryTokenReport {
	const inputTokens = total(calls, 'inputTokens');
	const outputTokens = total(calls, 'outputTokens');
	const cachedInputTokens = total(calls, 'cachedInputTokens');
	const totalTokens =
		inputTokens === null || outputTokens === null ? null : count(inputTokens + outputTokens);
	const missingCalls = calls.filter(
		(row) => row.inputTokens === null || row.outputTokens === null || row.cachedInputTokens === null
	).length;
	return {
		calls,
		missingCalls,
		totals: { inputTokens, cachedInputTokens, outputTokens, totalTokens }
	};
}
