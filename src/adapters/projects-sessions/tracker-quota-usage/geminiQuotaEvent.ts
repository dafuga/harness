// @harness-uid u_7yvyxezpns
import type { QuotaUsageEvent } from '../../../utils/projects-sessions/trackerQuotaUsage.types';
import { quotaCount, quotaObject, quotaTimestamp } from './quotaTranscriptFields';
import type { QuotaJsonRow } from './quotaTranscriptFields.types';

export function geminiQuotaEvent(row: QuotaJsonRow, session: string): QuotaUsageEvent | undefined {
	if (row.type === 'PLANNER_RESPONSE') return agyQuotaEvent(row, session);
	if (row.type !== 'gemini') return undefined;
	const { id, model } = row;
	const at = quotaTimestamp(row.timestamp);
	if (typeof id !== 'string' || typeof model !== 'string' || !Number.isFinite(at)) return undefined;
	const counts = quotaObject(row.tokens);
	const input = quotaCount(counts.input);
	const cacheRead = Math.min(input, quotaCount(counts.cached));
	const tokens = {
		input: input - cacheRead + quotaCount(counts.tool),
		output: quotaCount(counts.output) + quotaCount(counts.thoughts),
		cacheRead,
		cacheWrite: 0
	};
	if (!Object.values(tokens).some(Boolean)) return undefined;
	return { id: `gemini:${id}`, model, at, session, tokens };
}

function agyQuotaEvent(row: QuotaJsonRow, session: string): QuotaUsageEvent | undefined {
	const { model, step_index: step } = row;
	const at = quotaTimestamp(row.created_at);
	if (typeof model !== 'string' || typeof step !== 'number' || !Number.isFinite(at))
		return undefined;
	const tokens = {
		input: quotaCount(row.input_tokens),
		output: quotaCount(row.output_tokens),
		cacheRead: quotaCount(row.cache_read_tokens),
		cacheWrite: 0
	};
	if (!Object.values(tokens).some(Boolean)) return undefined;
	return { id: `gemini:${session}:${step}`, model, at, session, tokens };
}
