interface DesignedStep {
	id: string;
	outsideActions?: string[];
	callFactory?: { factory: string };
}

const referenceCheck = 'factory-reference-check:invoke';

/**
 * @pure The outside actions of each step that need a live handler. The runner itself makes the
 * reference check for a step that calls FactoryReferenceCheckFactory, so that one needs none.
 */
export function hostActions(steps: readonly DesignedStep[]): Map<string, string[] | undefined> {
	return new Map(
		steps.map(({ id, outsideActions, callFactory }) => [
			id,
			callFactory?.factory === 'FactoryReferenceCheckFactory'
				? outsideActions?.filter((action) => action !== referenceCheck)
				: outsideActions
		])
	);
}
