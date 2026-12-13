// adapter.remindersfactory-complete (adapter): Handle onDone only for authorized live rows, passing occurrence equal to armed time.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeComplete(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (input.onDone === undefined || typeof input.rowKey !== 'string' || input.rowKey.trim().length === 0) {
		throw codedError('onDone and non-empty rowKey are required', 'INVALID_INPUT');
	}
	if (input.showActions !== true || typeof input.armedAt !== 'string' || !input.armedAt.trim()) {
		throw codedError('complete action is not allowed for this row', 'ACTION_NOT_ALLOWED');
	}
	const rowKey = input.rowKey.trim();
	const occurrence = input.armedAt.trim();
	if (typeof input.onDone === 'function') {
		(input.onDone as (payload: { rowKey: string; occurrence: string }) => unknown)({
			rowKey,
			occurrence
		});
	}
	return {
		completed: true,
		occurrence
	};
}
