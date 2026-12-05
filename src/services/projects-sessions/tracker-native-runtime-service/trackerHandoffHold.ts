// @harness-uid u_bl6xl2h4a3
import type { TrackerModelItem } from '../../../utils/agents-providers/classifyTrackerTask.types';
import { redirectTrackerRung } from '../../../utils/agents-providers/redirectTrackerRung';
import { pickTrackerModel } from '../../../utils/agents-providers/pickTrackerModel';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { codexCreditsModel } from './trackerCodexCredits';
import { isCodexRateLimitExhausted } from './trackerCodexRateLimits';
import { trackerProviderHold, trackerRunQuotaPool } from './trackerProviderHolds';
import { trackerTaskTable } from './trackerTaskTable';
import {
	trackerAllowanceOrder,
	trackerClaudePreferredSince,
	trackerClaudePreferredUntil,
	trackerGeminiPreferredUntil
} from './trackerProviderPreference';

/** A handoff waits only for a hold on the provider it will start, not the one it leaves. */
export function trackerHandoffHold(
	store: TrackerPersistenceService,
	{ item, run, now }: { item: TrackerModelItem; run: { cli: string; model: string }; now: number }
): string | null {
	const claudePreferredUntil = trackerClaudePreferredUntil(store, now);
	const geminiPreferredUntil = trackerGeminiPreferredUntil(store, now);
	const quotaFallback = allowanceHandoff(store, { item, run, now });
	if (quotaFallback) return trackerProviderHold(store, quotaFallback, now);
	const next = redirectTrackerRung(item, run, {
		now,
		claudePreferredUntil,
		geminiPreferredUntil,
		geminiPreferredFallback: Boolean(trackerProviderHold(store, 'gemini', now)),
		codexExhausted: isCodexRateLimitExhausted(store, now),
		codexCreditsModel: codexCreditsModel(store, now),
		claudePreferredSince: trackerClaudePreferredSince(store, now)
	})?.rung;
	const { cli, model } = next ?? run;
	return trackerProviderHold(store, trackerRunQuotaPool(cli, model), now, model);
}

function allowanceHandoff(
	store: TrackerPersistenceService,
	{ item, run, now }: { item: TrackerModelItem; run: { cli: string; model: string }; now: number }
) {
	const pool = trackerRunQuotaPool(run.cli, run.model);
	const taskTable = trackerTaskTable(store, undefined, now);
	const held = () => trackerProviderHold(store, pool, now, run.model);
	if (item.model || !taskTable?.defaultAntigravity || !held()) return null;
	const { rung } = pickTrackerModel(item, {
		now,
		taskTable,
		allowanceOrder: trackerAllowanceOrder(store, now, true)
	});
	const nextPool = trackerRunQuotaPool(rung.cli, rung.model);
	return nextPool === pool ? null : nextPool;
}
