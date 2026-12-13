// adapter.remindersfactory-snooze (adapter): Handle onSnooze only for authorized live rows, passing the chosen snooze target timestamp at.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeSnooze(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (input.onSnooze === undefined || typeof input.rowKey !== 'string' || input.rowKey.trim().length === 0) {
		throw codedError('onSnooze and non-empty rowKey are required', 'INVALID_INPUT');
	}
	if (input.showActions !== true || typeof input.at !== 'string' || !input.at.trim()) {
		throw codedError('snooze action is not allowed for this row', 'ACTION_NOT_ALLOWED');
	}
	const rowKey = input.rowKey.trim();
	const at = input.at.trim();
	if (typeof input.onSnooze === 'function') {
		(input.onSnooze as (payload: { rowKey: string; at: string }) => unknown)({
			rowKey,
			at
		});
	}
	return {
		snoozed: true,
		at
	};
}
