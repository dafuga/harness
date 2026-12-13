// adapter.remindersfactory-present-agenda (adapter): Provide standard Reminders pageTitle, helperText, newReminderLabel, doneLabel and snoozeLabel copy.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executePresentAgenda(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (typeof input.summary !== 'string') {
		throw codedError('summary must be a string', 'INVALID_INPUT');
	}
	return {
		pageTitle: 'Reminders',
		helperText: 'Ordered by next due time. Open any row for details or act on due live reminders.',
		newReminderLabel: 'New reminder',
		doneLabel: 'Done',
		snoozeLabel: 'Snooze'
	};
}
