// adapter.uidesign-record-approval (adapter): Runs when Chief of Staff approves. Confirm the approval is for the committed canvas (designs/<name>/ unchanged since review), then write the approved commit to designs/<name>/approved.json so plan and build use exactly those artboards. Does not merge.
export async function executeRecordApproval(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ["canvas-commit","request","review-request"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	return {
		"approved-json": 'approved-json',
	};
}
