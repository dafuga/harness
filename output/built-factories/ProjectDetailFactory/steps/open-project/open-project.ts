// adapter.projectdetailfactory-open-project (adapter): Handle onOpenProject using the current authorized project id only (/projects/{id}/harness/pages).
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeOpenProject(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (
		input.onOpenProject === undefined ||
		typeof input.projectId !== 'string' ||
		input.projectId.trim().length === 0
	) {
		throw codedError('onOpenProject and non-empty projectId are required', 'INVALID_INPUT');
	}
	if (input.canOpenProject !== true) {
		throw codedError('project destination is unavailable', 'DESTINATION_UNAVAILABLE');
	}
	const route = `/projects/${encodeURIComponent(input.projectId.trim())}/harness/pages`;
	if (typeof input.onOpenProject === 'function') {
		(input.onOpenProject as (target: string) => void)(route);
	}
	return { route, opened: true };
}
