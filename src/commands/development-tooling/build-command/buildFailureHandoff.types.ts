// @harness-uid u_kw7hf3onif
import type { AdoptEffects } from './buildAdopt.types';
import type { FailureSort, SortedPart } from './buildFailureSort.types';
import type { BuildPart, PublishedPlan, TaskBuild } from './buildTask.types';

/** What the receipt keeps of a failed part's handover to a tool-fix item. */
export interface BuildHandoff {
	/** The folder holding the part's evidence, on the computer that built it. */
	evidence?: string;
	/** The tool-fix tracker item opened for the part; absent for a split, variant request or MOCK run. */
	doctor?: string;
	/** Why the handover failed; the next continue tries it again. */
	reason?: string;
	/** The part's stage rows at the handover: the same failure is handed over once. */
	rows?: number;
}

export interface HandedPart extends SortedPart {
	/** Set when the part is marked failed and handed to a tool-fix item. */
	handoff?: BuildHandoff;
}

export interface HandoffInput {
	item: string;
	build: TaskBuild;
	plan: PublishedPlan;
	part: BuildPart;
	/** How the failure was sorted: what is asked of whoever reads it. */
	sort: FailureSort;
}

/** The effect that hands a failed part over; a build whose ports have none hands over nothing. */
export interface HandoffPort {
	/** The build tree's kept candidates, for the free rejudge; without it none is judged again. */
	kept?: AdoptEffects;
	handoff?(input: HandoffInput): Promise<Pick<BuildHandoff, 'evidence' | 'doctor'>>;
}

export interface HandoffRequest extends HandoffInput {
	root: string;
	/** The part's queued module task: the brief and contract its coder was given. */
	task?: { instructions?: string; wantedContract?: unknown };
}

export interface HandoffEffects {
	env: Record<string, string | undefined>;
	call(args: string[], answers?: number[]): Promise<unknown>;
}
