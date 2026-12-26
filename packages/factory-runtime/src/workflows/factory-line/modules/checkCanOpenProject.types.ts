// @harness-uid u_canopen002
export interface CanOpenProjectSettings<P> {
	/** Reads the project for this person. Nothing, or a refusal it throws, means they cannot. */
	open: (actorId: string, projectId: string) => Promise<P | null | undefined>;
}

export type CanOpenProjectDecision<P> =
	| { allowed: true; project: P }
	| { allowed: false; reason: 'blank' | 'not-open' };
