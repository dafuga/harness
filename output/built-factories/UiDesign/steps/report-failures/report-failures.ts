// adapter.uidesign-report-failures (adapter): Runs only if rules still fail after two fix rounds. Stop the run, print what is still failing, and post one tracker comment if there is a tracker item. No review is requested.
export async function executeReportFailures(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ["check-report","request"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	return {
		"failure-report": 'failure-report',
	};
}
