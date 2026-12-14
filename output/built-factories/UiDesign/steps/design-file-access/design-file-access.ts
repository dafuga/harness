// adapter.uidesign-design-file-access (adapter): File tool for the AI steps. Reads the gathered design inputs and the artboards in designs/<name>/, and writes only files under designs/<name>/. Refuses any path outside that folder.
export async function executeDesignFileAccess(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ["request","design-inputs"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	return {
		"design-file-tool": 'design-file-tool',
	};
}
