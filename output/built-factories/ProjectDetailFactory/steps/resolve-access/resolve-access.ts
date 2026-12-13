// adapter.projectdetailfactory-resolve-access (adapter): Determine canOpenProject for an active authorized project and app availability when destination is supplied.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeResolveAccess(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (typeof input.projectId !== 'string' || input.projectId.trim().length === 0) {
		throw codedError('non-empty projectId is required', 'INVALID_INPUT');
	}
	const canOpenProject = Boolean(input.authorized !== false && input.active !== false);
	const available = Boolean(
		canOpenProject &&
			typeof input.appDestination === 'string' &&
			input.appDestination.trim().length > 0
	);
	return { canOpenProject, available };
}
