const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

function nonEmpty(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function projectMark(project: string): string {
	if (/^(projects|harness)$/i.test(project)) return 'checkerboard';
	const match = project.match(/[a-z0-9]/i);
	return match ? match[0].toUpperCase() : '';
}

function normalizeStatus(state: string, rowStatus: string): string {
	if (state === 'offline') return 'offline';
	if (state === 'blocked' || rowStatus === 'blocked') return 'blocked';
	if (state === 'running') return 'running';
	if (state === 'queued') return 'queued';
	if (state === 'finished' || rowStatus === 'done') return 'done';
	return rowStatus || state || 'open';
}

function resolveNowMs(now: unknown): number {
	if (typeof now === 'number' && Number.isFinite(now)) return now;
	if (typeof now === 'string' && now.trim()) {
		const parsed = Date.parse(now);
		if (Number.isFinite(parsed)) return parsed;
	}
	return Date.now();
}

function formatStarted(startedAt: unknown, now: unknown): string {
	if (typeof startedAt !== 'string' || !startedAt.trim()) return '';
	const parsed = Date.parse(startedAt);
	if (!Number.isFinite(parsed)) return '';
	const at = new Date(parsed);
	const nowDate = new Date(resolveNowMs(now));
	const days = Math.round(
		(new Date(at).setHours(0, 0, 0, 0) - new Date(nowDate).setHours(0, 0, 0, 0)) / 86_400_000
	);
	if (days === 0) return clock.format(at);
	if (days === -1) return 'Yesterday';
	if (days === 1) return `Tomorrow ${clock.format(at)}`;
	return Math.abs(days) < 7 ? weekday.format(at) : shortDate.format(at);
}

export async function executePresentCard(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		throw Object.assign(new Error('invalid present-card input'), { code: 'INVALID_INPUT' });
	}
	const project = nonEmpty(input.project);
	const state = nonEmpty(input.state);
	const rowStatus = nonEmpty(input.rowStatus);
	if (!project && !state && !rowStatus) {
		throw Object.assign(new Error('missing project, state, and rowStatus'), { code: 'INVALID_INPUT' });
	}
	return {
		mark: projectMark(project),
		status: normalizeStatus(state, rowStatus),
		started: formatStarted(input.startedAt, input.now)
	};
}
