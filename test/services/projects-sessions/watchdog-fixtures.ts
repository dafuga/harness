import { trackerCosRound } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import type { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { noon } from '../../support/trackerCosDeliveryFixture';
import { recordCapture } from '../../../src/utils/reports-media/record-capture/recordCapture';
import type {
	WatchdogItem,
	WatchdogPane,
	WatchdogRun
} from '../../../src/services/projects-sessions/WatchdogPaneService.types';

export const host = 'fixture-mac';
export const now = 3_600_000;
export const minute = 60_000;
export const codex =
	'Worked for a moment\n\n› \u001b[2mAsk a question\u001b[0m\n\n model · ~/fixture\n ? for shortcuts';
export const claude = 'Done\n──────────────\n❯ \n──────────────\n ? for shortcuts';
export const codexTrust =
	'Folder access\n\n/tmp/fixture\n\nTrust this folder?\n\n› 1. Trust and continue\n  2. Back to Agent Command Center\n\n enter continue · esc back';
export const claudeTrust =
	'Accessing workspace:\n\n/tmp/fixture\n\nQuick safety check: Is this a project you trust?\n\n❯ No, exit\n  Yes, I trust this folder\n\n Enter to confirm · Esc to cancel';

export function item(overrides: Partial<WatchdogItem> = {}): WatchdogItem {
	return { id: 'abc123fghj', title: 'Fixture task', status: 'in_progress', ...overrides };
}

export function pane(overrides: Partial<WatchdogPane> = {}): WatchdogPane {
	const name = overrides.name ?? 'auto-abc123-r4';
	return {
		name,
		key: `socket:fixture:${name}`,
		activity: now - 11 * minute,
		createdAt: now - 30 * minute,
		live: true,
		runnerSocket: true,
		readable: true,
		ready: true,
		attached: false,
		currentCommand: 'codex',
		x: 2,
		y: 2,
		screen: codex,
		...overrides
	};
}

export function run(overrides: Partial<WatchdogRun> = {}): WatchdogRun {
	return {
		id: 4,
		itemId: item().id,
		state: 'running',
		tmux: pane().name,
		cli: 'codex',
		startedAt: now - 30 * minute,
		...overrides
	};
}

export function clock(at: number, tick = 0): string {
	return `${String(at).padStart(15, '0')}-${String(tick).padStart(6, '0')}-fixture`;
}

export function recordReplayRuns(store: TrackerPersistenceService) {
	ensureTrackerRunSchema(store.database);
	store.database.exec(`INSERT INTO runs
		(item_id,rung,cli,model,state,outcome,queued_at,started_at,ended_at)
		VALUES ('78ceb9','sol','codex','fixture','finished','abandoned',
			${noon - 30 * minute},${noon - 30 * minute},${noon - 15 * minute}),
		('78ceb9','sol','codex','fixture','finished','blocked',
			${noon - 14 * minute},${noon - 14 * minute},${noon}),
		('78ceb9','sol','codex','fixture','running',NULL,
			${noon + 3 * minute},${noon + 3 * minute},NULL)`);
}

export function recordWatchdogOutcome(state: string, output: unknown): void {
	recordCapture(
		{
			evidence: 'watchdog-decision',
			kind: 'output',
			state,
			file: `watchdog-${state}.json`,
			mediaType: 'application/json'
		},
		JSON.stringify(output)
	);
}

const signal = new AbortController().signal;
export function cosChannel(
	store: TrackerPersistenceService,
	accept: () => boolean = () => true,
	beforeReceiptCheck?: () => void
) {
	let now = noon;
	const sent: string[] = [];
	const driver = {
		batchLimit: 4,
		scan: async () => null,
		nudge: async () => false,
		async receipts() {
			beforeReceiptCheck?.();
			return new Set<string>();
		},
		async send(alerts: readonly { reason: string }[]) {
			if (!accept()) return false;
			sent.push(...alerts.map(({ reason }) => reason));
			return true;
		}
	};
	const round = trackerCosRound(store, driver, {
		now: () => now,
		local: () => Object.values(readWatchdogAlerts(store))
	});
	return {
		sent,
		alerts: () => round.alerts().map(({ reason }) => reason),
		async run(at: number) {
			now = at;
			await round.run(signal, true);
		}
	};
}
