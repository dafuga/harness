// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { trackerQuotaRemaining } from './trackerQuotaReading';
import {
	codexCreditsAllowance,
	codexCreditsBalance,
	codexCreditsCover,
	codexCreditsHubExhausted,
	codexCreditsModel,
	codexReadingKey
} from './trackerCodexCredits';
import { readWatchdogAlerts } from './trackerHostWatchdogState';
import {
	cachedCodexRateLimitSchema,
	codexRateLimitFreshnessMs,
	readCodexRateLimits
} from './readCodexRateLimits';
import type {
	CodexRateLimitReading,
	ReadCodexRateLimitsOptions
} from './trackerCodexRateLimits.types';

export {
	readCodexLogRateLimits,
	readCodexRateLimitCache,
	readCodexRateLimits
} from './readCodexRateLimits';

const warn95Key = 'codex_quota_warn95_window';
const creditsKey = 'codex_credits_balance_seen';

/** Record reading in meta and alert CoS at >=95% usage and on any credit balance drop. */
export function observeCodexRateLimits(
	store: Pick<TrackerPersistenceService, 'getMeta' | 'writeMeta' | 'node' | 'appendLocal'>,
	reading: CodexRateLimitReading | null,
	now: number
): void {
	if (!reading) return;
	store.writeMeta({
		[codexReadingKey]: JSON.stringify({
			at: reading.at,
			usedPercent: reading.usedPercent,
			creditsBalance: reading.creditsBalance,
			resetsAt: reading.resetsAt
		})
	});
	checkNinetyFiveAlert(store as TrackerPersistenceService, reading, now);
	checkCreditsDropAlert(store as TrackerPersistenceService, reading, now);
	checkCreditsFloorAlert(store as TrackerPersistenceService, now);
}

/** Once per allowance: its balance is spent down to the floor. */
function checkCreditsFloorAlert(store: TrackerPersistenceService, now: number): void {
	const allowance = codexCreditsAllowance(store, now);
	const reading = allowance && codexCreditsBalance(store, now);
	if (!reading || Number(reading.balance) >= allowance.floor) return;
	const key = 'codex:credits-floor';
	const identity = String(allowance.set_at);
	if (readWatchdogAlerts(store)[key]?.identity === identity) return;
	recordWatchdogAlert(
		store,
		{
			itemId: 'codex-credits',
			kind: 'codex-credits-floor',
			key,
			reason: `Codex credit balance ${reading.balance} on ${store.node} fell under the ${allowance.floor} floor; ${allowance.model} launches on credits are stopped.`,
			identity,
			localOnly: true
		},
		now
	);
}

function checkNinetyFiveAlert(
	store: TrackerPersistenceService,
	reading: CodexRateLimitReading,
	now: number
): void {
	if (reading.usedPercent < 95) {
		if (store.getMeta(warn95Key)) store.writeMeta({ [warn95Key]: '' });
		return;
	}
	const windowId = reading.resetsAt ?? 'current';
	if (store.getMeta(warn95Key) === windowId) return;
	store.writeMeta({ [warn95Key]: windowId });
	const pct = Math.round(reading.usedPercent);
	const reset = reading.resetsAt ? ` (resets ${reading.resetsAt})` : '';
	recordWatchdogAlert(
		store,
		{
			itemId: 'codex-quota',
			kind: 'codex-quota-95',
			key: 'codex:quota-95',
			reason: `Codex quota reached ${pct}% on ${store.node}${reset}. Never spend credits; switch launches to Gemini.`,
			identity: windowId,
			localOnly: true
		},
		now
	);
}

function checkCreditsDropAlert(
	store: TrackerPersistenceService,
	reading: CodexRateLimitReading,
	now: number
): void {
	if (reading.creditsBalance === null) return;
	const current = Number(reading.creditsBalance);
	if (!Number.isFinite(current)) return;
	const prior = store.getMeta(creditsKey);
	const previous = prior ? Number(prior) : NaN;
	const expected = codexCreditsModel(store, now) !== undefined;
	if (!expected && Number.isFinite(previous) && current < previous) {
		const drop = Number((previous - current).toFixed(4));
		recordWatchdogAlert(
			store,
			{
				itemId: 'codex-credits',
				kind: 'codex-credits-drop',
				key: 'codex:credits-drop',
				reason: `Codex credit balance dropped on ${store.node}: ${prior} -> ${reading.creditsBalance} (-${drop}).`,
				identity: `${prior}->${reading.creditsBalance}`,
				localOnly: true
			},
			now
		);
	}
	if (prior !== reading.creditsBalance) store.writeMeta({ [creditsKey]: reading.creditsBalance });
}

/** Read, store, and alert on Codex rate_limits in one call. */
export async function watchCodexRateLimits(
	store: TrackerPersistenceService,
	options: ReadCodexRateLimitsOptions
): Promise<CodexRateLimitReading | null> {
	const reading = await readCodexRateLimits(options);
	observeCodexRateLimits(store, reading, options.now);
	return reading;
}

/** True when Codex weekly/session quota is at 100% from either stored reading or local cache. */
export function isCodexRateLimitExhausted(
	store: Pick<TrackerPersistenceService, 'getMeta'>,
	now: number,
	quotaDir?: string
): boolean {
	if (trackerQuotaRemaining('codex', now, quotaDir) === 0) return true;
	if (codexCreditsHubExhausted(store, now)) return true;
	const raw = store.getMeta(codexReadingKey);
	if (!raw) return false;
	try {
		const parsed = cachedCodexRateLimitSchema.parse(JSON.parse(raw));
		return (
			now - parsed.at >= 0 &&
			now - parsed.at < codexRateLimitFreshnessMs &&
			parsed.usedPercent >= 100
		);
	} catch {
		return false;
	}
}

/** A running Codex session must stop at 100%, unless a credits allowance covers its model. */
export function isCodexSessionPastLimit(
	store: TrackerPersistenceService,
	{ model, runId }: { model?: string; runId?: number },
	now: number
): boolean {
	if (!isCodexRateLimitExhausted(store, now)) return false;
	return !codexCreditsCover(store, model ?? runModel(store, runId), now);
}

function runModel(store: TrackerPersistenceService, runId?: number): string | undefined {
	if (runId === undefined) return undefined;
	const row = store.database.prepare('SELECT model FROM runs WHERE id = ?').get(runId);
	return (row as { model?: string | null } | undefined)?.model ?? undefined;
}
