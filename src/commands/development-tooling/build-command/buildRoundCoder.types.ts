// @harness-uid u_kw7hf3onif

/** Who writes one round of a part when it is not the model its task was queued with. */
export interface RoundCoder {
	model: string;
	intelligence: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
}

/** What a build keeps of how its coder was chosen. */
export interface NamedCoder {
	/** The caller named the coder with --model: no round of the build is given to another. */
	coderNamed?: boolean;
}

/**
 * What one worker run of a part may take: its judged coder turns, repairs included. A round the
 * fallback coder writes names that coder too: it runs the task in place of the task's own model.
 */
export type Turns = number | { turns: number; coder: RoundCoder };
