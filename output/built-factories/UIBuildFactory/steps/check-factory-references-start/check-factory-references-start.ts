// UIBuildFactory step calling FactoryReferenceCheckFactory in pure mock mode.
export async function executeCheckFactoryReferencesStart(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	return {
		"factory-check-start": { phase: "build-start", checked: true, target: input.name ?? input["target name"] ?? "" }
	};
}
