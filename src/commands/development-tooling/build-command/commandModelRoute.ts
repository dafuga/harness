// @harness-uid u_kw7hf3onif
/**
 * Fixed model route for `harness design`, `harness plan`, and `harness build`.
 * Every model call in the three commands uses Claude Haiku at max effort, with no lower effort
 * and no automatic escalation to another model, but for the build's one fallback coder below.
 */
export const commandCli = 'claude' as const;
export const commandModel = 'claude-haiku-5-5' as const;
export const commandEffort = 'max' as const;
export const commandModelSpec = `${commandModel}:${commandEffort}` as const;

/**
 * Who writes the next round of a part once the default coder has failed it in `afterRounds`
 * rounds: on real tester rows (#1371), or stopped at the call limit with nothing judged (#1402).
 * The one place that names this model and its effort.
 */
export const fallbackCoder = {
	model: 'claude-sonnet-5-5',
	intelligence: 'high',
	afterRounds: 2
} as const;

const allowedSpecs = new Set(['haiku', 'haiku:max', commandModel, commandModelSpec]);

/** The fixed route every `harness design`, `harness plan`, and `harness build` call uses. */
export function commandModelRoute() {
	return {
		id: 'haiku',
		cli: commandCli,
		model: commandModel,
		effort: commandEffort
	};
}

/** Whether an explicit model option names Claude Haiku at max effort (or is omitted). */
export function isHaikuMaxSpec(spec: string | undefined): boolean {
	if (spec === undefined) return true;
	return allowedSpecs.has(spec.trim().toLowerCase());
}

/** Reject any model other than Claude Haiku or any effort below max. */
export function assertHaikuMaxSpec(spec: string | undefined, label: string): void {
	if (isHaikuMaxSpec(spec)) return;
	throw new RangeError(`${label} must be ${commandModelSpec} (got "${spec}")`);
}
