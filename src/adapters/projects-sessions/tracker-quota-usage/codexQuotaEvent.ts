// @harness-uid u_qzfkf6yqxd
import type {
	QuotaTokens,
	QuotaUsageEvent
} from '../../../utils/projects-sessions/trackerQuotaUsage.types';
import { quotaCount, quotaObject, quotaTimestamp } from './quotaTranscriptFields';
import type { QuotaJsonRow, QuotaJsonValue } from './quotaTranscriptFields.types';
import type { CodexQuotaState } from './codexQuotaEvent.types';
export type { CodexQuotaState } from './codexQuotaEvent.types';

export function codexQuotaEvents(
	session: string,
	initialModel = 'unknown',
	saved?: CodexQuotaState
) {
	let model = saved?.model ?? initialModel;
	let previous: QuotaTokens | undefined = saved?.previous;
	let sequence = saved?.sequence ?? 0;
	function read(row: QuotaJsonRow): QuotaUsageEvent | undefined {
		const payload = quotaObject(row.payload);
		if (row.type === 'turn_context' && typeof payload.model === 'string') model = payload.model;
		if (row.type !== 'event_msg' || payload.type !== 'token_count') return undefined;
		const info = quotaObject(payload.info);
		const total = codexTokens(info.total_token_usage);
		if (!total) return undefined; // also excludes balance-only ticks
		const last = codexTokens(info.last_token_usage);
		const tokens = previous ? delta(total, previous, last) : (last ?? total);
		previous = total;
		const at = quotaTimestamp(row.timestamp);
		if (!Number.isFinite(at) || !Object.values(tokens).some(Boolean)) return undefined;
		return { id: `${session}:${++sequence}`, model, at, session, tokens };
	}

	// Each metadata segment has its own token totals, while event IDs span the transcript.
	function resetSegment(nextModel = 'unknown') {
		previous = undefined;
		model = nextModel;
	}

	const state = (): CodexQuotaState => ({ model, previous, sequence });

	return { read, resetSegment, state };
}

function delta(total: QuotaTokens, previous: QuotaTokens, last?: QuotaTokens): QuotaTokens {
	if (
		total.input < previous.input ||
		total.output < previous.output ||
		total.cacheRead < previous.cacheRead
	)
		return last ?? total;
	return {
		input: total.input - previous.input,
		output: total.output - previous.output,
		cacheRead: total.cacheRead - previous.cacheRead,
		cacheWrite: 0
	};
}

function codexTokens(value: QuotaJsonValue): QuotaTokens | undefined {
	const fields = quotaObject(value);
	if (typeof fields.input_tokens !== 'number' || typeof fields.output_tokens !== 'number')
		return undefined;
	const input = quotaCount(fields.input_tokens);
	const cacheRead = Math.min(input, quotaCount(fields.cached_input_tokens));
	return {
		input: input - cacheRead,
		output: quotaCount(fields.output_tokens),
		cacheRead,
		cacheWrite: 0
	};
}
