// adapter.remindersfactory-read-reminders (adapter): Merge authorized live and stored reminders while keeping live (itemId) and stored (id) rowKey namespaces separate.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

function asRecord(value: unknown): Record<string, unknown> {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

export async function executeReadReminders(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (!Array.isArray(input.liveReminders) || !Array.isArray(input.storedReminders)) {
		throw codedError('liveReminders and storedReminders must be arrays', 'INVALID_INPUT');
	}
	if (input.authorized === false) {
		throw codedError('viewer is not authorized to read reminders', 'UNAUTHORIZED');
	}
	const live = input.liveReminders.map((item) => {
		const row = asRecord(item);
		return {
			...row,
			rowKey: 'live:' + String(row.itemId),
			source: 'live'
		};
	});
	const stored = input.storedReminders.map((item) => {
		const row = asRecord(item);
		return {
			...row,
			rowKey: 'stored:' + String(row.id),
			source: 'stored'
		};
	});
	const rows = [...live, ...stored];
	return {
		rows,
		rowKey: rows[0]?.rowKey ?? ''
	};
}
