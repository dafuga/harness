// adapter.projectdetailfactory-present-project (adapter): Derive project monogram mark from visible name and authorized repository label description.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executePresentProject(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (typeof input.name !== 'string' || input.name.trim().length === 0) {
		throw codedError('non-empty name is required', 'INVALID_INPUT');
	}
	const trimmedName = input.name.trim();
	const alphaMatch = trimmedName.match(/[a-z0-9]/i);
	const mark = /^(projects|harness)$/i.test(trimmedName)
		? 'checkerboard'
		: alphaMatch
			? alphaMatch[0].toUpperCase()
			: '';
	const description =
		input.authorized !== false && typeof input.repositoryLabel === 'string'
			? input.repositoryLabel.trim()
			: '';
	return { mark, description };
}
