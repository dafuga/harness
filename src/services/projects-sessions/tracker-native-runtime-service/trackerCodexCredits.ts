// @harness-uid u_bl6xl2h4a3
import { z } from 'zod';
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../utils/agents-providers/parseTrackerModelSpec';
import { activePreferenceEnd } from '../../../utils/agents-providers/preferredClaudeRoute';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type { TrackerWireValue } from '../TrackerHubSyncService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { cachedCodexRateLimitSchema, codexRateLimitFreshnessMs } from './readCodexRateLimits';
import type {
	TrackerCodexCreditBalance,
	TrackerCodexCreditsMeta,
	TrackerCodexCreditsRequest,
	TrackerCodexCreditsAllowance,
	TrackerCodexCreditsGrant
} from './trackerCodexCredits.types';

/** Where this computer keeps its own latest Codex rate-limit reading. */
export const codexReadingKey = 'codex_rate_limit_reading';
const grantKey = 'tracker_codex_credits_allowance';
const hubBalanceKey = 'tracker_codex_credits_hub_balance';
const clockSkewMs = 60_000;

const grantSchema: z.ZodType<TrackerCodexCreditsGrant> = z.object({
	model: z.string().nullable(),
	until: z.iso.datetime({ offset: true }).nullable(),
	floor: z.number().min(0).nullable(),
	set_at: z.number()
});
const balanceSchema = z.object({
	balance: z.string(),
	at: z.number(),
	usedPercent: z.number().optional()
});
const policySchema = z.object({
	codex_credits: z.object({ grant: grantSchema, balance: balanceSchema.nullable() })
});

function readGrant(store: TrackerCodexCreditsMeta): TrackerCodexCreditsGrant | undefined {
	const value = store.getMeta(grantKey);
	return value ? grantSchema.parse(JSON.parse(value)) : undefined;
}

/** The allowance in force; none once cancelled or past its end. */
export function codexCreditsAllowance(
	store: TrackerCodexCreditsMeta,
	now: number
): TrackerCodexCreditsAllowance | null {
	const grant = readGrant(store);
	const until = activePreferenceEnd(grant?.until, now);
	if (!grant?.model || grant.floor === null || !until) return null;
	return { model: grant.model, floor: grant.floor, until, set_at: grant.set_at };
}

/** The freshest balance read here or by the hub; every computer shares the one account. */
export function codexCreditsBalance(
	store: TrackerCodexCreditsMeta,
	now: number
): TrackerCodexCreditBalance | null {
	const readings = [localBalance(store), parsedBalance(store.getMeta(hubBalanceKey))];
	const fresh = readings.filter((reading): reading is TrackerCodexCreditBalance =>
		isFresh(reading, now)
	);
	return fresh.sort((a, b) => b.at - a.at)[0] ?? null;
}

function isFresh(reading: TrackerCodexCreditBalance | null, now: number): boolean {
	if (!reading) return false;
	return now - reading.at < codexRateLimitFreshnessMs && reading.at - now <= clockSkewMs;
}

/**
 * While the allowance is on, the hub's limit reading holds here too: a computer with no reading of
 * its own must not start another Codex model on the shared account's credits.
 */
export function codexCreditsHubExhausted(store: TrackerCodexCreditsMeta, now: number): boolean {
	if (!codexCreditsAllowance(store, now)) return false;
	const hub = parsedBalance(store.getMeta(hubBalanceKey));
	return isFresh(hub, now) && (hub?.usedPercent ?? 0) >= 100;
}

function localBalance(store: TrackerCodexCreditsMeta): TrackerCodexCreditBalance | null {
	const raw = store.getMeta(codexReadingKey);
	const reading = raw ? cachedCodexRateLimitSchema.safeParse(JSON.parse(raw)).data : undefined;
	if (!reading?.creditsBalance) return null;
	return { balance: reading.creditsBalance, at: reading.at, usedPercent: reading.usedPercent };
}

function parsedBalance(raw: string | null): TrackerCodexCreditBalance | null {
	return raw ? (balanceSchema.safeParse(JSON.parse(raw)).data ?? null) : null;
}

/** The one model that may start on credits now. An unknown balance never spends. */
export function codexCreditsModel(store: TrackerCodexCreditsMeta, now: number): string | undefined {
	const allowance = codexCreditsAllowance(store, now);
	const reading = allowance && codexCreditsBalance(store, now);
	return reading && Number(reading.balance) >= allowance.floor ? allowance.model : undefined;
}

export function codexCreditsCover(
	store: TrackerCodexCreditsMeta,
	model: string | undefined,
	now: number
): boolean {
	return model !== undefined && codexCreditsModel(store, now) === model;
}

/** Why the allowance for this model cannot be used, to end the quota hold with. */
export function codexCreditsShortfall(
	store: TrackerCodexCreditsMeta,
	model: string | undefined,
	now: number
): string {
	const allowance = codexCreditsAllowance(store, now);
	if (!allowance || allowance.model !== model) return '';
	const reading = codexCreditsBalance(store, now);
	if (!reading) return '; the Codex credit balance is unknown, so no credits are spent';
	return `; Codex credit balance ${reading.balance} is under the ${allowance.floor} floor`;
}

export function trackerCodexCreditsStatus(store: TrackerCodexCreditsMeta, now: number) {
	const allowance = codexCreditsAllowance(store, now);
	const reading = codexCreditsBalance(store, now);
	return {
		allowance: allowance && { ...allowance, set_at: new Date(allowance.set_at).toISOString() },
		balance: reading?.balance ?? null,
		balance_at: reading ? new Date(reading.at).toISOString() : null,
		covering: codexCreditsModel(store, now) !== undefined
	};
}

/** Grant or cancel the allowance. */
export function writeTrackerCodexCredits(
	store: TrackerPersistenceService,
	request: TrackerCodexCreditsRequest,
	now: number
): void {
	store.writeMeta({ [grantKey]: JSON.stringify(grantFrom(request, now)) });
}

const usage =
	'allow-credits codex needs a Codex model, a future ISO --until time with an offset and a --floor of 0 or more';

function grantFrom(request: TrackerCodexCreditsRequest, now: number): TrackerCodexCreditsGrant {
	const { provider, model, until, floor } = request;
	if (provider !== 'codex') throw trackerItemError(usage, 400);
	if (model === null) return { model, until: null, floor: null, set_at: now };
	const end = z.iso.datetime({ offset: true }).safeParse(until).data;
	const least = z.number().min(0).safeParse(floor).data;
	const named = codexModel(model);
	if (!named || !end || Date.parse(end) <= now || least === undefined)
		throw trackerItemError(usage, 400);
	return { model: named, until: new Date(end).toISOString(), floor: least, set_at: now };
}

function codexModel(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	try {
		const rung = parseTrackerModelSpec(value, ladderFrom());
		return rung.cli === 'codex' ? rung.model : undefined;
	} catch {
		return undefined;
	}
}

/** What the hub tells each spoke: the allowance and the hub's own balance reading. */
export function trackerCodexCreditsPolicy(store: TrackerCodexCreditsMeta, now: number) {
	const grant = readGrant(store);
	return grant ? { codex_credits: { grant, balance: codexCreditsBalance(store, now) } } : {};
}

/** Take the hub's allowance when it was set after the one held here, and always its balance. */
export function observeTrackerCodexCredits(
	store: TrackerPersistenceService,
	policy: TrackerWireValue
): void {
	const incoming = policySchema.safeParse(policy);
	if (!incoming.success) return;
	const { grant, balance } = incoming.data.codex_credits;
	const newer = grant.set_at > (readGrant(store)?.set_at ?? -1);
	const held = balance ? JSON.stringify(balance) : '';
	const changed = held !== (store.getMeta(hubBalanceKey) ?? '');
	if (!newer && !changed) return;
	store.writeMeta({
		...(newer && { [grantKey]: JSON.stringify(grant) }),
		[hubBalanceKey]: held
	});
}
