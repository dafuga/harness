// @harness-uid u_4wqhxvxxau
import { classifyTrackerTask, projectOf } from './classifyTrackerTask';
import type { TrackerModelItem } from './classifyTrackerTask.types';
import { pickTrackerModel } from './pickTrackerModel';
import type { TrackerModelSelectionOptions } from './pickTrackerModel.types';
import { trackerModelHistory } from './trackerRunReport';
import type { TrackerRunRow } from './trackerRunReport.types';

/** Pick a model with learning from finished runs on similar tasks. Pins ignore history. */
export function pickTrackerModelFromRuns(
	item: TrackerModelItem,
	finished: () => readonly TrackerRunRow[],
	selection: Omit<TrackerModelSelectionOptions, 'history'> = {}
) {
	const { cfg } = selection;
	const history = item.model
		? undefined
		: trackerModelHistory(
				finished(),
				{ kind: classifyTrackerTask(item), project: projectOf(item) },
				cfg?.autolaunch?.learning?.minSamples
			);
	return pickTrackerModel(item, { ...selection, history });
}
