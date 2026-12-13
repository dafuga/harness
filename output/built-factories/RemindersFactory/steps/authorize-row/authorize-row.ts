// adapter.remindersfactory-authorize-row (adapter): Allow complete/snooze actions only on live reminders with unchanged armed time and no prior accepted action.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeAuthorizeRow(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (typeof input.source !== 'string' || input.source.trim().length === 0) {
		throw codedError('source must be a non-empty string', 'INVALID_INPUT');
	}
	const showActions = Boolean(
		input.source === 'live' &&
		typeof input.armedAt === 'string' &&
		input.armedAt.trim() &&
		input.armedAt === input.currentArmedAt &&
		input.acceptedAction !== true
	);
	return { showActions };
}
