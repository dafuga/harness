// @harness-uid u_xba7ieg4je
import {
	isTrackerTaskType,
	trackerTaskType
} from '../../../utils/agents-providers/trackerTaskType';
import { trackerBrief } from '../../../utils/projects-sessions/trackerBrief';
import type { TrackerItem, TrackerItemRow } from '../TrackerItemReadRepository.types';

/** Show an explicit task type on any item and infer it for tasks and recurring jobs. */
export function trackerTaskTypeFields(
	row: TrackerItemRow,
	notes: TrackerItem['notes_log']
): Pick<TrackerItem, 'task_type' | 'task_type_inferred' | 'explicit_model'> {
	const explicit = isTrackerTaskType(row.task_type);
	if (!explicit && row.kind && row.kind !== 'task' && row.kind !== 'recurring') return {};
	return {
		task_type: trackerTaskType({
			...row,
			sensitive: Boolean(Number(row.sensitive)),
			brief: trackerBrief(notes)
		}),
		task_type_inferred: !explicit,
		...(row.explicit_model && { explicit_model: row.explicit_model })
	};
}
