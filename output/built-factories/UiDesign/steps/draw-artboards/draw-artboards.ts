// service.uidesign-draw-artboards (service): Draw the screen as HTML artboards in designs/<name>/ at desktop, tablet and phone (390px) width, using only shared tokens and shared components. Reuses the existing canvas as a starting point if there is one.
export async function executeDrawArtboards(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
	for (const name of ["request","design-inputs","design-file-tool"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	const facts: Record<string, unknown> = {};
	for (const tool of ["design-file-access"]) facts[tool] = await deps.tools[tool]({ ...input });
	const reply = await deps.model({ prompt: "Draw the screen as HTML artboards in designs/<name>/ at desktop, tablet and phone (390px) width, using only shared tokens and shared components. Reuses the existing canvas as a starting point if there is one.", facts });
	return {
		"artboards-html": reply["artboards-html"],
	};
}
