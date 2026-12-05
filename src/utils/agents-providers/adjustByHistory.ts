// @harness-uid u_gs5pnxnxt4
import type {
	TrackerLadderConfig,
	TrackerLearningConfig,
	TrackerModelRung
} from './parseTrackerModelSpec.types';
import type { TrackerModelHistory } from './pickTrackerModel.types';

/** Skip models that failed most similar tasks; further efforts of one model share its record. */
export function adjustByHistory(
	ladder: readonly TrackerModelRung[],
	history?: TrackerModelHistory,
	cfg?: TrackerLadderConfig
) {
	const why: string[] = [];
	let index = 0;
	for (;;) {
		const { id } = ladder[index];
		// Further efforts of the same model share its record, so learning moves to the next model.
		const next = ladder.findIndex((step, at) => at > index && step.id !== id);
		const poor = next < 0 ? undefined : poorSuccess(history?.[id], cfg?.autolaunch?.learning);
		if (poor === undefined) break;
		why.push(`${id} succeeded ${Math.round(poor * 100)}% on similar tasks`);
		index = next;
	}
	return { index, why };
}

function poorSuccess(
	counts: TrackerModelHistory[string],
	{ minSamples = 3, upBelow = 0.5 }: TrackerLearningConfig = {}
) {
	if (!counts || counts.ok + counts.fail < minSamples) return undefined;
	const rate = counts.ok / (counts.ok + counts.fail);
	return rate < upBelow ? rate : undefined;
}
