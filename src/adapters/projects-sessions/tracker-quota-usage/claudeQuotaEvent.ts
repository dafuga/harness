// @harness-uid u_qaqbl4ziky
import type { QuotaUsageEvent } from '../../../utils/projects-sessions/trackerQuotaUsage.types';
import { quotaCount, quotaObject, quotaTimestamp } from './quotaTranscriptFields';
import type { QuotaJsonRow } from './quotaTranscriptFields.types';

export function claudeQuotaEvent(row: QuotaJsonRow, session: string): QuotaUsageEvent | undefined {
	if (row.type !== 'assistant') return undefined;
	const { id, model, usage } = quotaObject(row.message);
	const at = quotaTimestamp(row.timestamp);
	if (typeof id !== 'string' || typeof model !== 'string' || !Number.isFinite(at)) return undefined;
	const fields = quotaObject(usage);
	const tokens = {
		input: quotaCount(fields.input_tokens),
		output: quotaCount(fields.output_tokens),
		cacheRead: quotaCount(fields.cache_read_input_tokens),
		cacheWrite: quotaCount(fields.cache_creation_input_tokens)
	};
	if (!Object.values(tokens).some(Boolean)) return undefined;
	return { id: `claude:${id}`, model, at, session, tokens };
}
