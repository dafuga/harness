function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function formatBoardTitle(raw: string): string {
	return raw.replace(/https?:\/\/\S+/g, (match) => {
		try {
			return new URL(match).hostname;
		} catch {
			return match;
		}
	});
}

function newestNoteText(notes: unknown, authorized: boolean): string {
	if (!authorized || !Array.isArray(notes)) return '';
	let bestTs = -Infinity;
	let bestText = '';
	for (const note of notes) {
		if (!isRecord(note) || typeof note.at !== 'string' || typeof note.text !== 'string') continue;
		const text = note.text.trim();
		if (!text) continue;
		const ts = Date.parse(note.at);
		if (!Number.isFinite(ts) || ts < bestTs) continue;
		bestTs = ts;
		bestText = text;
	}
	return bestText;
}

export async function executeReadCard(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (
		!isRecord(input) ||
		!Array.isArray(input.cards) ||
		typeof input.selectedItemId !== 'string' ||
		!input.selectedItemId.trim()
	) {
		throw Object.assign(new Error('invalid read-card input'), { code: 'INVALID_INPUT' });
	}
	if (input.authorized === false) {
		throw Object.assign(new Error('task not authorized'), { code: 'TASK_NOT_FOUND' });
	}
	const targetId = input.selectedItemId.trim();
	const card = input.cards.find(
		(entry) => isRecord(entry) && isRecord(entry.row) && entry.row.itemId === targetId
	);
	if (!isRecord(card) || !isRecord(card.row)) {
		throw Object.assign(new Error(`task not found: ${targetId}`), { code: 'TASK_NOT_FOUND' });
	}
	const row = card.row;
	const project = typeof card.project === 'string' ? card.project.trim() : '';
	const title = typeof row.title === 'string' ? formatBoardTitle(row.title) : '';
	const agent = typeof row.owner === 'string' && row.owner.trim() ? row.owner.trim() : '';
	const currentWork = typeof row.now === 'string' && row.now.trim() ? row.now.trim() : '';
	return {
		project,
		title,
		id: String(row.itemId),
		agent,
		currentWork,
		latestNote: newestNoteText(card.notes, input.authorized !== false),
		state: typeof row.state === 'string' ? row.state : '',
		rowStatus: typeof row.status === 'string' ? row.status : '',
		startedAt: typeof row.startedAt === 'string' ? row.startedAt : ''
	};
}
