// @harness-uid u_bl6xl2h4a3
import type { TrackerLadderConfig } from '../../../utils/agents-providers/parseTrackerModelSpec.types';
import type { TrackerModelSelectionOptions } from '../../../utils/agents-providers/pickTrackerModel.types';
import { trackerProviderHold } from './trackerProviderHolds';
import {
	antigravityClaudePool,
	trackerAntigravityRemaining,
	trackerAntigravitySonnetAvailable,
	trackerQuotaRemaining
} from './trackerQuotaReading';
import { z } from 'zod';
import { activePreferenceEnd } from '../../../utils/agents-providers/preferredClaudeRoute';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerWireValue } from '../TrackerHubSyncService.types';
import type {
	TrackerPreferredProvider,
	TrackerProviderPreference
} from './trackerProviderPreference.types';

const metaKey = 'tracker_provider_preference';

/** A cleared preference keeps its time, so clearing on the hub also reaches every computer. */
const stored: z.ZodType<TrackerProviderPreference> = z.object({
	provider: z.enum(['claude', 'gemini']).nullable(),
	until: z.iso.datetime({ offset: true }).nullable(),
	set_at: z.number(),
	since: z.number().optional()
});

export function readTrackerProviderPreference(
	store: Pick<TrackerPersistenceService, 'getMeta'>
): TrackerProviderPreference | undefined {
	const value = store.getMeta(metaKey);
	return value ? stored.parse(JSON.parse(value)) : undefined;
}

export function writeTrackerProviderPreference(
	store: TrackerPersistenceService,
	preference: TrackerProviderPreference
): void {
	store.writeMeta({ [metaKey]: JSON.stringify(preference) });
}

/** The end of the Claude preference while it is on. */
export function trackerClaudePreferredUntil(
	store: Pick<TrackerPersistenceService, 'getMeta'>,
	now: number
): string | undefined {
	const preference = readTrackerProviderPreference(store);
	return preference?.provider === 'claude' ? activePreferenceEnd(preference.until, now) : undefined;
}

/** The end of the Gemini preference while it is on. */
export function trackerGeminiPreferredUntil(
	store: Pick<TrackerPersistenceService, 'getMeta'>,
	now: number
): string | undefined {
	const preference = readTrackerProviderPreference(store);
	return preference?.provider === 'gemini' ? activePreferenceEnd(preference.until, now) : undefined;
}

/** When the preference in force began, optionally filtered to one provider. */
export function trackerClaudePreferredSince(
	store: Pick<TrackerPersistenceService, 'getMeta'>,
	now: number,
	provider?: TrackerPreferredProvider
): number | undefined {
	const preference = readTrackerProviderPreference(store);
	if (!preference?.provider || !activePreferenceEnd(preference.until, now)) return undefined;
	if (provider && preference.provider !== provider) return undefined;
	return preference.since ?? preference.set_at;
}

/** What status and the Hub show; null once cleared or expired. */
export function activeTrackerProviderPreference(
	store: Pick<TrackerPersistenceService, 'getMeta'>,
	now: number
) {
	const preference = readTrackerProviderPreference(store);
	const until = activePreferenceEnd(preference?.until, now);
	return preference?.provider && until
		? { provider: preference.provider, until, set_at: new Date(preference.set_at).toISOString() }
		: null;
}

/** Take the hub's preference when it was set after the one held here. */
export function observeTrackerProviderPreference(
	store: TrackerPersistenceService,
	policy: TrackerWireValue
): void {
	const incoming = z.object({ provider_preference: stored }).safeParse(policy);
	if (!incoming.success) return;
	const next = incoming.data.provider_preference;
	if (next.set_at <= (readTrackerProviderPreference(store)?.set_at ?? -1)) return;
	writeTrackerProviderPreference(store, next);
}

export function trackerAllowanceOrder(
	store: TrackerPersistenceService,
	at: number,
	native: boolean
) {
	return {
		partner:
			native &&
			trackerAntigravitySonnetAvailable(store, at) &&
			!trackerProviderHold(store, antigravityClaudePool, at),
		codex: !trackerProviderHold(store, 'codex', at),
		claude: !trackerProviderHold(store, 'claude', at),
		gemini:
			native &&
			!trackerProviderHold(store, 'gemini', at) &&
			(trackerAntigravityRemaining(store, 'gemini', at) ?? 0) > 0
	};
}

function hostGeminiUnavailable(
	store: TrackerPersistenceService,
	{
		local,
		configured,
		now,
		platform
	}: { local: boolean; configured: boolean; now: number; platform: typeof process.platform }
) {
	if (!local) return false;
	return (
		!configured ||
		Boolean(trackerProviderHold(store, 'gemini', now)) ||
		(platform === 'darwin' && trackerAntigravityRemaining(store, 'gemini', now) === null)
	);
}

function claudeFallbackAvailable(store: TrackerPersistenceService, at: number) {
	return !!trackerProviderHold(store, 'codex', at) && !trackerProviderHold(store, 'claude', at);
}

/** Due work can transfer before claim. Only the receiving host knows its CLI and usage. */
function localGeminiPlacement(
	store: TrackerPersistenceService,
	defaultGemini: 'neon' | undefined,
	{ now, platform }: { now: number; platform: typeof process.platform }
): TrackerModelSelectionOptions['geminiPlacement'] {
	if (trackerProviderHold(store, 'gemini', now)) return undefined;
	if (defaultGemini) {
		// Only the Mac app publishes a reading. Elsewhere the launch preflight and quota hold decide.
		const unread =
			platform === 'darwin' && trackerAntigravityRemaining(store, 'gemini', now) === null;
		return unread ? undefined : 'neon';
	}
	const low = (provider: 'claude' | 'codex') =>
		Boolean(trackerProviderHold(store, provider, now)) ||
		(trackerQuotaRemaining(provider, now) ?? 100) < 25;
	return low('claude') && low('codex') ? 'overflow' : 'simple';
}

export function hostGeminiOptions(
	store: TrackerPersistenceService,
	{
		configured,
		local,
		defaultGemini,
		routing,
		at,
		platform
	}: {
		configured: boolean;
		local: boolean;
		defaultGemini?: 'neon';
		routing: TrackerLadderConfig['autolaunch'];
		at: number;
		platform: typeof process.platform;
	}
) {
	const geminiPlacement =
		configured && local
			? localGeminiPlacement(store, defaultGemini, { now: at, platform })
			: undefined;
	return {
		cfg: {
			autolaunch: { ...routing, gemini: { ...routing?.gemini, enabled: Boolean(geminiPlacement) } }
		},
		geminiPlacement,
		geminiClaudeFallback:
			local && !geminiPlacement && Boolean(defaultGemini) && claudeFallbackAvailable(store, at),
		geminiPreferredFallback: hostGeminiUnavailable(store, { local, configured, now: at, platform })
	};
}
