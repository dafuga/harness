// adapter.uidesign-request-review (adapter): Runs only when all rules pass. Make one review sheet PNG per width showing every artboard (MOCK stamped on the sheet in mock mode), commit the canvas, and ask Chief of Staff for review on the tracker item with one approval question.
export async function executeRequestReview(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ["artboards-html","artboard-pngs","request"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	return {
		"review-sheets": 'review-sheets',
		"canvas-commit": 'canvas-commit',
		"review-request": 'review-request',
	};
}
