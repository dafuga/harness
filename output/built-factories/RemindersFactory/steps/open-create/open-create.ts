// adapter.remindersfactory-open-create (adapter): Handle onNewReminder by opening the existing dialog or new-reminder chat with no inline form.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeOpenCreate(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (input.onNewReminder === undefined) {
		throw codedError('onNewReminder is required', 'INVALID_INPUT');
	}
	if (typeof input.onNewReminder === 'function') {
		(input.onNewReminder as () => unknown)();
	}
	return { opened: true };
}
