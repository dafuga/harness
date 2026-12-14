// adapter.projectdetailfactory-read-history (adapter): Expose authorized commits collection with shortCommit hash, subject and formatted authoredAt.
function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

function formatAuthoredAt(raw: unknown): string {
	if (typeof raw !== 'string' || raw.trim().length === 0) return '';
	const parsed = new Date(raw.trim());
	if (Number.isNaN(parsed.getTime())) return '';
	return new Intl.DateTimeFormat('en-GB', {
		dateStyle: 'short',
		timeStyle: 'short'
	}).format(parsed);
}

export async function executeReadHistory(
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	if (typeof input.projectId !== 'string' || input.projectId.trim().length === 0) {
		throw codedError('non-empty projectId is required', 'INVALID_INPUT');
	}
	if (input.authorized === false || !Array.isArray(input.commits) || input.commits.length === 0) {
		return { historyAvailable: false, commitHash: '', subject: '', authoredAt: '' };
	}
	const first = (input.commits as unknown[]).find(
		(candidate): candidate is Record<string, unknown> =>
			typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate)
	);
	if (!first) {
		return { historyAvailable: false, commitHash: '', subject: '', authoredAt: '' };
	}
	const commitHash = typeof first.hash === 'string' ? first.hash.trim().slice(0, 7) : '';
	const subject = typeof first.subject === 'string' ? first.subject.trim() : '';
	const authoredAt = formatAuthoredAt(first.authoredAt);
	return { historyAvailable: true, commitHash, subject, authoredAt };
}
