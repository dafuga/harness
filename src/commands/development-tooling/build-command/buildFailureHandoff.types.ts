// @harness-uid u_kw7hf3onif
import type { BuildPart, PublishedPlan, TaskBuild } from './buildTask.types';

/** What the receipt keeps of a failed part's handover to the failure doctor. */
export interface BuildHandoff {
	/** The folder holding the part's evidence, on the computer that built it. */
	evidence?: string;
	/** The tracker item that was told; absent when the project names none or the run is MOCK. */
	doctor?: string;
	/** Why the handover failed; the next continue tries it again. */
	reason?: string;
	/** The part's stage rows at the handover: the same failure is handed over once. */
	rows?: number;
}

export interface HandedPart {
	/** Set when the part is marked failed and handed to the failure doctor. */
	handoff?: BuildHandoff;
}

export interface HandoffInput {
	item: string;
	build: TaskBuild;
	plan: PublishedPlan;
	part: BuildPart;
}

/** The effect that hands a failed part over; a build whose ports have none hands over nothing. */
export interface HandoffPort {
	handoff?(input: HandoffInput): Promise<Pick<BuildHandoff, 'evidence' | 'doctor'>>;
}

export interface HandoffRequest extends HandoffInput {
	root: string;
	/** The part's queued module task: the brief and contract its coder was given. */
	task?: { instructions?: string; wantedContract?: unknown };
}

export interface HandoffEffects {
	env: Record<string, string | undefined>;
	call(args: string[]): Promise<unknown>;
}
