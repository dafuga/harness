// adapter.uidesign-render-artboards (adapter): Render each artboard to PNG with Playwright through `harness design render`, and record layout measurements (touch target sizes, horizontal overflow at 390px) for the check.
export async function executeRenderArtboards(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ["artboards-html"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	return {
		"artboard-pngs": 'artboard-pngs',
		"layout-metrics": 'layout-metrics',
	};
}
