// adapter.remindersfactory-present-row (adapter): Format reminder title, dueLabel, sourceLabel (project/repeat/deadline), accessible openLabel and dueNow highlighted flag.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

function shortenTitle(raw: string): string {
	const trimmed = raw.trim();
	if (trimmed.length <= 120) return trimmed;
	return `${trimmed.slice(0, 117).trimEnd()}...`;
}

function formatDueLabel(whenRaw: string, whenMs: number, nowMs: number): string {
	if (!whenRaw || !Number.isFinite(whenMs)) return whenRaw;
	const whenDate = new Date(whenMs);
	const nowDate = new Date(nowMs);
	const sameDay =
		whenDate.getFullYear() === nowDate.getFullYear() &&
		whenDate.getMonth() === nowDate.getMonth() &&
		whenDate.getDate() === nowDate.getDate();
	if (sameDay) {
		return new Intl.DateTimeFormat('en-GB', {
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		}).format(whenDate);
	}
	return new Intl.DateTimeFormat('en-GB', {
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	})
		.format(whenDate)
		.replace(/,\s*/g, ' ');
}

export async function executePresentRow(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw codedError('input must be an object', 'INVALID_INPUT');
	}
	if (typeof input.title !== 'string' || input.title.trim().length === 0) {
		throw codedError('title must be a non-empty string', 'INVALID_INPUT');
	}
	const title = shortenTitle(input.title);
	const whenRaw =
		typeof input.at === 'string' && input.at.trim()
			? input.at.trim()
			: typeof input.dueAt === 'string'
				? input.dueAt.trim()
				: '';
	const nowMs = typeof input.now === 'number' && Number.isFinite(input.now) ? input.now : Date.now();
	const parsedWhen = whenRaw ? Date.parse(whenRaw) : Number.NaN;
	const dueNow = Boolean(whenRaw && Number.isFinite(parsedWhen) && parsedWhen <= nowMs);
	const dueLabel = formatDueLabel(whenRaw, parsedWhen, nowMs);
	const sourceLabel = [input.project, input.repeat, input.deadline]
		.filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
		.map((part) => part.trim())
		.join(' · ');
	const openLabel = `Open ${title}`;
	return {
		title,
		dueLabel,
		sourceLabel,
		openLabel,
		highlighted: dueNow
	};
}
