// @harness-uid u_bl6xl2h4a3
import { z } from 'zod';
import type { TrackerWireValue } from '../TrackerHubSyncService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

const claudePauseKey = 'tracker_claude_pause';

const storedClaudePause = z.object({
	until: z.iso.datetime({ offset: true }).nullable(),
	set_at: z.number()
});

export function readTrackerClaudePause(store: Pick<TrackerPersistenceService, 'getMeta'>) {
	const value = store.getMeta(claudePauseKey);
	return value ? storedClaudePause.parse(JSON.parse(value)) : undefined;
}

export function writeTrackerClaudePause(
	store: TrackerPersistenceService,
	pause: z.infer<typeof storedClaudePause>
): void {
	store.writeMeta({ [claudePauseKey]: JSON.stringify(pause) });
}

/** Take the hub's Claude pause when it was set after the one held here. */
export function observeTrackerClaudePause(
	store: TrackerPersistenceService,
	policy: TrackerWireValue
): void {
	const incoming = z.object({ claude_pause: storedClaudePause }).safeParse(policy);
	if (!incoming.success) return;
	const next = incoming.data.claude_pause;
	if (next.set_at <= (readTrackerClaudePause(store)?.set_at ?? -1)) return;
	writeTrackerClaudePause(store, next);
}

export function trackerClaudePause(store: Pick<TrackerPersistenceService, 'getMeta'>, now: number) {
	const until = readTrackerClaudePause(store)?.until ?? null;
	const active = until !== null && now < Date.parse(until);
	return { claude_paused: active, claude_paused_until: active ? until : null };
}
