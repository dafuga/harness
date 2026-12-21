// UIBuildFactory step calling FactoryReferenceCheckFactory in pure mock mode.
export async function executeCheckFactoryReferencesBeforeLand(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	return {
		"factory-check-before-land": { phase: "build-end", checked: true, target: input.name ?? input["target name"] ?? "" }
	};
}
