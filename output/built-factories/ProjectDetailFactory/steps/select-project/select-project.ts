// adapter.projectdetailfactory-select-project (adapter): Resolve the selected authorized project by id from the actor's projects list.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

export async function executeSelectProject(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (!Array.isArray(input.projects) || !isNonEmptyString(input.selectedProjectId)) {
		throw codedError('projects array and non-empty selectedProjectId are required', 'INVALID_INPUT');
	}
	if (input.authorized === false) {
		throw codedError('selected project is not authorized', 'PROJECT_NOT_FOUND');
	}
	const targetId = input.selectedProjectId.trim();
	const match = (input.projects as unknown[]).find(
		(candidate): candidate is Record<string, unknown> =>
			typeof candidate === 'object' &&
			candidate !== null &&
			(candidate as Record<string, unknown>).id === targetId
	);
	if (!match) {
		throw codedError(`project ${targetId} was not found`, 'PROJECT_NOT_FOUND');
	}
	const repositoryLabel =
		typeof match.repository === 'string'
			? match.repository.trim()
			: typeof match.repositoryLabel === 'string'
				? match.repositoryLabel.trim()
				: '';
	return {
		projectId: String(match.id),
		name: typeof match.name === 'string' ? match.name.trim() : String(match.id),
		repositoryLabel,
		active: match.active !== false && match.archived !== true
	};
}
