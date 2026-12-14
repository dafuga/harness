// @harness-uid u_bl6xl2h4a3
import { readUrgentTrackerWorkstreams } from '../../../repositories/projects-sessions/tracker-item-read-repository/readUrgentTrackerWorkstreams';
import {
	describeUrgentWorkstream,
	urgentWorkstreamAlertKind
} from '../../../utils/projects-sessions/trackerWorkstream';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

const workstreamEpisodesKey = 'watchdog_urgent_workstream_episodes';

/** Keep the episode identity as its facts change, so a redrafted reason cannot resend it. */
export function urgentWorkstreamAlerts(
	store: TrackerPersistenceService,
	now: number
): TrackerWatchdogAlert[] {
	const raw = store.getMeta(workstreamEpisodesKey) ?? '{}';
	const previous = JSON.parse(raw) as Record<string, { id: string; at: number }>;
	const episodes: typeof previous = {};
	const alerts = (readUrgentTrackerWorkstreams(store.database, now) ?? []).map((report) => {
		const item_id = report.id;
		const at = report.stalled_since;
		const kind = urgentWorkstreamAlertKind;
		const retained = previous[item_id];
		const ongoingHold = report.holds.some(
			({ overdue, review_at }) => overdue && Date.parse(review_at) <= (retained?.at ?? 0)
		);
		const continued = retained && (ongoingHold || report.evidence.at <= retained.at);
		const episode = continued ? retained : { at, id: `${store.node}:${item_id}:${kind}:${now}` };
		episodes[item_id] = episode;
		return {
			...episode,
			item_id,
			kind,
			host: store.node,
			identity: episode.id,
			reason: `Urgent workstream stalled. ${describeUrgentWorkstream(report)}`
		};
	});
	const next = JSON.stringify(episodes);
	if (next !== raw) store.writeMeta({ [workstreamEpisodesKey]: next });
	return alerts;
}
