// adapter.remindersfactory-group-rows (adapter): Group visible reminder rows into work and personal sections with heading, count, rows and emptyText.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

export async function executeGroupRows(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (!Array.isArray(input.rows)) {
		throw codedError('rows must be an array', 'INVALID_INPUT');
	}
	const scope = input.selectedScope === 'work' || input.selectedScope === 'personal' ? input.selectedScope : 'all';
	let workRows: unknown[] = [];
	let personalRows: unknown[] = [];
	for (const row of input.rows) {
		const group =
			row && typeof row === 'object' && !Array.isArray(row)
				? (row as Record<string, unknown>).group
				: undefined;
		if (group === 'personal') {
			personalRows.push(row);
		} else {
			workRows.push(row);
		}
	}
	if (scope === 'work') {
		personalRows = [];
	} else if (scope === 'personal') {
		workRows = [];
	}
	return {
		work: {
			heading: 'Work',
			count: workRows.length,
			rows: workRows,
			emptyText: 'No work reminders'
		},
		personal: {
			heading: 'Personal',
			count: personalRows.length,
			rows: personalRows,
			emptyText: 'No personal reminders'
		}
	};
}
