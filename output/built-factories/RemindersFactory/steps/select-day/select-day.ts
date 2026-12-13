// adapter.remindersfactory-select-day (adapter): Resolve local todayIso day and handle onToday to return to the current calendar day.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

function formatLocalIsoDate(date: Date): string {
	const year = String(date.getFullYear());
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

export async function executeSelectDay(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (input.onToday === undefined && input.selectedDay === undefined && input.now === undefined) {
		throw codedError('one of onToday, selectedDay, or now is required', 'INVALID_INPUT');
	}
	const baseDate = typeof input.now === 'number' && Number.isFinite(input.now) ? new Date(input.now) : new Date();
	const todayIso = formatLocalIsoDate(baseDate);
	if (input.onToday === true || typeof input.onToday === 'function') {
		if (typeof input.onToday === 'function') {
			(input.onToday as () => unknown)();
		}
		return { day: todayIso };
	}
	if (typeof input.selectedDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.selectedDay.trim())) {
		return { day: input.selectedDay.trim() };
	}
	return { day: todayIso };
}
