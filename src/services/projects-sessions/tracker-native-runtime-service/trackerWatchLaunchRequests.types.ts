import type { TrackerItemRow } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { trackerScheduleHold } from '../../../utils/projects-sessions/trackerScheduleHold';

export type LaunchRequestRow = TrackerItemRow & {
	auto: string | null;
	clock: string | null;
	target: string;
	source: string;
	priority: string | null;
};

export type LaunchRequest = {
	id: string;
	auto: string | null;
	due: string | null;
	clock: string;
	source: string;
	priority: string | null;
	held: boolean;
	heldReason: ReturnType<typeof trackerScheduleHold> extends infer H
		? H extends { reason: infer R }
			? R | null
			: null
		: null;
	checkpoint: string | null;
	age: number;
	computer: string;
};
