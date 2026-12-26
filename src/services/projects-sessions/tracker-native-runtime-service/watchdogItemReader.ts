// @harness-uid u_bl6xl2h4a3
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { PendingTrackerAnswer } from './trackerAnswerDelivery.types';
import { readWatchdogAlerts } from './trackerHostWatchdogState';

const needsNoteHistory = ({ status }: Pick<TrackerItem, 'status'>) =>
	status === 'open' || status === 'in_progress';
const paneItemPattern = /(?:^|[-_])([a-z0-9]{6,10})(?:-r\d+)?$/i;

function resolveExtraItem(items: TrackerItemReadRepository, ref: string): TrackerItem | undefined {
	try {
		return items.getStored(ref);
	} catch {
		const prefix = paneItemPattern.exec(ref)?.[1];
		if (!prefix) return undefined;
		try {
			return items.get(prefix);
		} catch {
			return undefined;
		}
	}
}

/** Fast watermark for answer delivery so idle polls skip scanning historical answered items. */
export function answerRunWatermark(store: TrackerPersistenceService): string {
	const db = store.database;
	const row = db
		.prepare(
			"SELECT (SELECT count(*) FROM runs WHERE state <> 'finished') AS live, (SELECT coalesce(max(id), 0) FROM runs) AS max_id"
		)
		.get() as { live?: number; max_id?: number } | undefined;
	return `${store.maxSeq()}:${row?.live ?? 0}:${row?.max_id ?? 0}`;
}

export function answerRun(runs: TrackerRunReadRepository, answer: PendingTrackerAnswer) {
	const history = runs.list({ itemId: answer.id }).filter(({ started_at }) => started_at != null);
	const answeredAt = Date.parse(answer.answeredAt);
	return history.some(({ started_at }) => started_at! <= answeredAt) ? history.at(-1) : undefined;
}

export function clearResolvedAnswerAlerts(
	store: TrackerPersistenceService,
	pending: PendingTrackerAnswer[],
	alertKind: string
) {
	const generations = new Map(pending.map(({ id, generation }) => [id, generation]));
	const alerts = Object.entries(readWatchdogAlerts(store));
	const retained = alerts.filter(
		([, alert]) => alert.kind !== alertKind || generations.get(alert.item_id) === alert.identity
	);
	if (alerts.length !== retained.length)
		store.writeMeta({ watchdog_alerts: JSON.stringify(Object.fromEntries(retained)) });
}

/** Read active items plus any closed items still referenced by live panes or unfinished runs. */
export function watchdogItemReader(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	now: () => number
) {
	const liveRunIds = store.database.prepare(
		"SELECT DISTINCT item_id FROM runs WHERE state <> 'finished'"
	);
	return (extraRefs?: Iterable<string>): TrackerItem[] => {
		const active = items.list({ limit: -1 }, now(), needsNoteHistory);
		const seen = new Set(active.map(({ id }) => id));
		const rows = [...active];
		const runRows = liveRunIds.all() as { item_id: string }[];
		for (const ref of [...(extraRefs ?? []), ...runRows.map(({ item_id }) => item_id)]) {
			if (!ref || seen.has(ref)) continue;
			const item = resolveExtraItem(items, ref);
			if (!item || seen.has(item.id)) continue;
			seen.add(item.id);
			rows.push(item);
		}
		return rows;
	};
}
