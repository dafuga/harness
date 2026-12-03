// @harness-uid u_kw7hf3onif
import type { TaskLaunchEvent } from '../../../repositories/agents-providers/ModuleTaskRepository.types';

/** The work limit of one part's worker turn and what its launches waited. */
export interface PartLimit {
	/** Aborts with a TimeoutError once the turn has worked for the limit. */
	signal: AbortSignal;
	/** The words a turn the limit stopped fails with. */
	reason: string;
	/** Stops the clock while a launch waits or stalls and starts it again when one starts. */
	onLaunch: (event: TaskLaunchEvent) => void;
	/** Time this turn's launches waited so far, a wait still going on included. */
	waited: () => number;
	clear: () => void;
}
