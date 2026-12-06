// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { WatchdogIdleService } from '../WatchdogIdleService';
import { WatchdogStartupService } from '../WatchdogStartupService';
import { watchdogSnapshot } from './trackerHostWatchdogState';
import { readTrackerSessionHealth } from './trackerSessionHealthRuntime';
import { readTrackerSlotState } from './trackerSlotInvariants';
import { detectRunStruggles } from './trackerStruggleSignals';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

export function watchdogLaunchHold(enabled?: () => boolean): string | null {
	return enabled?.() === false ? 'automatic launcher disabled' : null;
}

export function inspectHostWatchdog(
	host: {
		store: TrackerPersistenceService;
		items: TrackerItemReadRepository;
		driver: TrackerWatchdogPort;
	},
	options: {
		readItems: () => readonly TrackerItem[];
		now: () => number;
		automaticEnabled?: () => boolean;
		slotCap?: number | null;
	}
) {
	const { store, items, driver } = host;
	const { readItems, now, automaticEnabled, slotCap = null } = options;
	return async (id: string | null, signal: AbortSignal) => {
		const panes = await driver.scan(signal);
		if (!panes) return { computer: store.node, available: false, sessions: [], recovery: [] };
		const rows = readItems();
		const snapshot = watchdogSnapshot(store, rows, panes, now());
		const automaticHold = watchdogLaunchHold(automaticEnabled);
		const itemId = id ? items.resolve(id).id : undefined;
		const slots = readTrackerSlotState(store, panes, { now: snapshot.now, cap: slotCap });
		return {
			computer: store.node,
			available: true,
			slots: { ...slots.report, violations: slots.violations },
			sessions: new WatchdogIdleService().plan({ ...snapshot, itemId }).actions,
			startup: new WatchdogStartupService().plan({ ...snapshot, itemId }).actions,
			struggles: detectRunStruggles(store, { rows, snapshot }).filter(
				(entry) => !itemId || entry.item.id === itemId
			),
			recovery: readTrackerSessionHealth(store, rows, panes, snapshot.now)
				.filter((issue) => !itemId || itemId === issue.item_id)
				.map((issue) =>
					issue.recover && automaticHold
						? {
								...issue,
								recover: false,
								reason: `${issue.reason} Recovery held: ${automaticHold}.`
							}
						: issue
				)
		};
	};
}
