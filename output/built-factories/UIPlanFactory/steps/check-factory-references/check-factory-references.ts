// UIPlanFactory step calling FactoryReferenceCheckFactory in pure mock mode.
export async function executeCheckFactoryReferences(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	return {
		"factory-check-result": { phase: "plan", checked: true, target: input.name ?? input["target name"] ?? "" }
	};
}
