// @harness-uid u_g7kdpz7bel
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';

export interface ResolvedIncidentTarget {
	itemId: string;
	run?: TrackerListedRun;
}
