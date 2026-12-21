import listed from './unvaluedSteps.json' with { type: 'json' };

/** Built steps that had no expected values when the judge began to need them. Only shrinks. */
export const unvaluedSteps: ReadonlySet<string> = new Set(listed);

/** A listed step with no expected values may land; it is counted and never counted as passed. */
export function gateReplay(
	factory: string,
	parts: { stepId: string; status: string }[],
	allowed: ReadonlySet<string> = unvaluedSteps
) {
	const unvalued = parts.filter(
		(part) => part.status === 'no-expected-values' && allowed.has(`${factory}/${part.stepId}`)
	);
	const blocking = parts
		.filter((part) => part.status !== 'passed' && !unvalued.includes(part))
		.map((part) => `${part.stepId} ${part.status}`);
	return { blocking, unvalued: unvalued.length };
}
