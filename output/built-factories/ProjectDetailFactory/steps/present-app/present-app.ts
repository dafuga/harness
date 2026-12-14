// adapter.projectdetailfactory-present-app (adapter): Return neutral iconKind when app metadata is absent and Open or Unavailable actionLabel according to access.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

export async function executePresentApp(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (!isNonEmptyString(input.name) && !isNonEmptyString(input.id)) {
		throw codedError('non-empty name or id is required', 'INVALID_INPUT');
	}
	const iconKind =
		typeof input.iconMetadata === 'string' && input.iconMetadata.trim().length > 0
			? input.iconMetadata.trim()
			: 'neutral';
	const actionLabel = input.available === true ? 'Open' : 'Unavailable';
	return { iconKind, actionLabel };
}
