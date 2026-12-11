// adapter.uidesign-gather-inputs (adapter): Gather from the repo the shared design tokens, the shared components (Card, Pill, Notice, EmptyState, Modal, Select) and any existing canvas for this name. Stop if tokens or components are missing.
export async function executeGatherInputs(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ["request"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	return {
		"design-inputs": 'design-inputs',
	};
}
