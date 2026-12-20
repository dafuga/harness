// @harness-uid u_gvqtr5mdwv
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerSpokeLoopOptions } from '../TrackerSpokeLoopService.types';
import type { TrackerSpokeStore } from '../TrackerSpokeSyncService.types';
import type { z } from 'zod';
import type { agentControlCommand } from './trackerAgentControl';

export type AgentControlCommand = z.infer<typeof agentControlCommand>;

export interface TrackerAgentControlOptions {
	store: TrackerSpokeStore;
	link: Omit<TrackerSpokeLoopOptions, 'store'>;
	runs: Pick<TrackerRunReadRepository, 'activeLocal'>;
	/** Must atomically verify command ownership, incarnation, position and prior state.
	 * Return the observed new state only after a confirmed, idempotent transition. */
	transition?(
		command: Readonly<AgentControlCommand>,
		target: { id: number; itemId: string; startedAt: number; expected: 'running' | 'paused' },
		signal: AbortSignal
	): Promise<'paused' | 'running' | undefined>;
}
