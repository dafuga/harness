// adapter.remindersfactory-summarize (adapter): Compute desktopChips, phoneChips (hidden when zero due) and 14-day visible/due-now summary.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

function extractRows(section: unknown): Record<string, unknown>[] {
	if (!section || typeof section !== 'object' || Array.isArray(section)) return [];
	const rows = (section as Record<string, unknown>).rows;
	if (!Array.isArray(rows)) return [];
	return rows.filter(
		(row): row is Record<string, unknown> => Boolean(row && typeof row === 'object' && !Array.isArray(row))
	);
}

function isWithinFourteenDays(row: Record<string, unknown>, nowMs: number): boolean {
	const whenRaw =
		typeof row.at === 'string' && row.at.trim()
			? row.at.trim()
			: typeof row.dueAt === 'string' && row.dueAt.trim()
				? row.dueAt.trim()
				: '';
	if (!whenRaw) return true;
	const parsed = Date.parse(whenRaw);
	if (!Number.isFinite(parsed)) return true;
	return parsed <= nowMs + FOURTEEN_DAYS_MS;
}

export async function executeSummarize(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (
		!input.work ||
		typeof input.work !== 'object' ||
		Array.isArray(input.work) ||
		!input.personal ||
		typeof input.personal !== 'object' ||
		Array.isArray(input.personal)
	) {
		throw codedError('work and personal sections must be objects', 'INVALID_INPUT');
	}
	const nowMs = typeof input.now === 'number' && Number.isFinite(input.now) ? input.now : Date.now();
	const allRows = [...extractRows(input.work), ...extractRows(input.personal)];
	let total = 0;
	let dueCount = 0;
	for (const row of allRows) {
		if (!isWithinFourteenDays(row, nowMs)) continue;
		total += 1;
		if (row.highlighted === true) {
			dueCount += 1;
		}
	}
	return {
		desktopChips: dueCount > 0 ? [{ label: `${dueCount} due`, icon: 'dot' }] : [],
		phoneChips: dueCount > 0 ? [{ label: String(dueCount), icon: 'dot' }] : [],
		summary: `${total} upcoming over 14 days · ${dueCount} due now`
	};
}
