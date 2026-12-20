// @harness-uid u_wlip653voz
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { checkTrackerItem } from '../../../utils/projects-sessions/checkTrackerItem';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type {
	TrackerAdapterAction,
	TrackerAdapterIntakeContext,
	TrackerAdapterIntakeRecord
} from '../TrackerAdapterPollService.types';

export function duplicateIntakeMatches(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	record: TrackerAdapterIntakeRecord
): string[] {
	if (record.externalId.startsWith('comment:')) return [];
	const { store, dependencies, policy } = context;
	const now = (dependencies.now ?? store.now)();
	const sourcePrefix = (policy?.titlePrefix ?? source.target) + ' #';
	const rows = new TrackerItemReadRepository(store.database)
		.candidates(now)
		.filter((item) =>
			item.project ? item.project === source.project : item.agent === source.agent
		)
		.map((item) => ({ ...item, title: item.title && intakeTitle(item.title, sourcePrefix) }));
	const title = intakeTitle(record.title, sourcePrefix);
	const matches = checkTrackerItem(rows, title, { agent: source.agent, now });
	return (matches.ignored.length ? matches.ignored : matches.open).map(({ id }) => id);
}

function intakeTitle(title: string, sourcePrefix: string): string {
	if (!title.startsWith(sourcePrefix) || /\(GitHub comment \d+\)$/.test(title)) return title;
	return title.slice(sourcePrefix.length).replace(/^\d+:\s+/, '');
}

/** Preserve the refusal for review without linking status or acknowledging work upstream. */
export function recordDuplicateIntake(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	action: TrackerAdapterAction
): void {
	const ids = action.matching_item_ids ?? [];
	if (!ids.length) return;
	recordWatchdogAlert(
		context.store,
		{
			itemId: ids[0],
			kind: 'cos-message',
			key: `duplicate-intake:${source.id}:${action.external_id}`,
			identity: ids.join(','),
			reason: `Tracker adapter skipped ${action.url}. Review similar items ${ids.join(', ')}.`
		},
		(context.dependencies.now ?? context.store.now)()
	);
}
