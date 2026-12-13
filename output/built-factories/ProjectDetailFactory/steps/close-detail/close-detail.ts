// adapter.projectdetailfactory-close-detail (adapter): Handle onBack by clearing selected project and returning to the projects list without tracker writes.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeCloseDetail(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (input.onBack === undefined) {
		throw codedError('onBack is required', 'INVALID_INPUT');
	}
	if (typeof input.onBack === 'function') {
		(input.onBack as () => void)();
	}
	return { selectedProjectId: null, returnView: 'projects' };
}
