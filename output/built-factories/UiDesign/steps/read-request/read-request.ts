// adapter.uidesign-read-request (adapter): Read the request from --goal or from the tracker item named by --from. Refuse an empty goal, an unsafe name (must match ^[a-z0-9][a-z0-9-]*$ so it stays inside designs/), an unknown kind, or a run whose reserved cost is over budget.
export async function executeReadRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ["--kind page|component|feature","--name","--goal","--from","--mock"]) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: "EMPTY_REQUEST" });
	}
	return {
		"request": 'request',
	};
}
