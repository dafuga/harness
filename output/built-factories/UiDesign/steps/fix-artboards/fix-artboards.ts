// service.uidesign-fix-artboards (service): Runs only if check-rules failed. Fix the named failing artboards only. After each round the harness re-renders and re-checks. At most two rounds; if rules still fail, stop and go to report-failures.
export async function executeFixArtboards(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
	for (const name of ["check-report","artboards-html","design-inputs","design-file-tool"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	const facts: Record<string, unknown> = {};
	for (const tool of ["design-file-access"]) facts[tool] = await deps.tools[tool]({ ...input });
	const reply = await deps.model({ prompt: "Runs only if check-rules failed. Fix the named failing artboards only. After each round the harness re-renders and re-checks. At most two rounds; if rules still fail, stop and go to report-failures.", facts });
	return {
		"artboards-html": reply["artboards-html"],
		"artboard-pngs": reply["artboard-pngs"],
		"check-report": reply["check-report"],
	};
}
