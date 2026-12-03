// @harness-uid u_2d4uqig2pk
import { QaSyncError } from '../../core/agents-providers/QaSyncError';
import type {
	QaHumanComment,
	QaTrackerItem,
	QaTrackerNotes
} from '../../core/agents-providers/qaSync.types';
import type { TrackerNoteAdapterConfig } from './TrackerNoteAdapter.types';

const itemId = /^[a-z0-9]{6,12}$/;
interface CommentTarget {
	status: string;
	blocked_reason?: string | null;
	runs: { state: string; ended_at: number | null; node?: string; tmux?: string }[];
	notes_log: { at: string; text: string }[];
}

/** Routes human QA comments to Tracker and alerts its Chief of Staff inbox. */
export class TrackerNoteAdapter implements QaTrackerNotes {
	constructor(private readonly config: TrackerNoteAdapterConfig) {}

	async commentItems(): Promise<QaTrackerItem[]> {
		const out = await this.config.run([
			'list',
			'--agent',
			this.config.agent,
			'--status',
			'all',
			'--json'
		]);
		const rows: unknown = JSON.parse(out);
		if (!Array.isArray(rows)) throw new QaSyncError('Tracker returned unreadable output.');
		return (rows as Record<string, unknown>[]).flatMap((row) =>
			row.agent === this.config.agent &&
			row.sensitive !== true &&
			row.status !== 'ignored' &&
			!row.deleted &&
			typeof row.id === 'string' &&
			typeof row.title === 'string'
				? [{ id: row.id, title: row.title, ...(row.status === 'done' && { done: true }) }]
				: []
		);
	}

	async note(id: string, text: string, comment?: QaHumanComment): Promise<void> {
		if (!itemId.test(id)) throw new QaSyncError('Invalid tracker item id.');
		if (!text || text.startsWith('-')) throw new QaSyncError('Invalid tracker note.');
		if (!comment) {
			await this.config.run(['note', id, text]);
			return;
		}
		const item = JSON.parse(await this.config.run(['show', id, '--json'])) as CommentTarget;
		if (item.status === 'ignored') return;
		if (!item.notes_log.some((note) => note.text === text))
			await this.config.run(['note', id, text]);
		const reason = attentionReason(item, comment);
		if (!reason) return;
		const heading = text.split('\n', 1)[0];
		await this.config.run([
			'alert',
			id,
			`${reason} — ${heading} (${new Date(comment.at).toISOString()}). Review the latest human reply.`
		]);
	}
}

export type { TrackerNoteAdapterConfig } from './TrackerNoteAdapter.types';

function attentionReason(item: CommentTarget, comment: QaHumanComment): string | undefined {
	const active = item.runs.some(
		(run) => run.state === 'running' && run.ended_at === null && run.node && run.tmux
	);
	const state = attentionState(item, comment.at, active);
	if (!state && !comment.failedRetest) return undefined;
	const event = comment.failedRetest ? 'Failed retest' : 'New human reply';
	return `${event} (${state ?? 'owner is running'})`;
}

function attentionState(item: CommentTarget, at: number, active: boolean): string | undefined {
	if (item.status === 'blocked') {
		const block = [...item.notes_log]
			.reverse()
			.find((note) => note.text === `blocked: ${item.blocked_reason}`);
		return block && Date.parse(block.at) < at ? 'stale block reason' : 'item is blocked';
	}
	if (item.status === 'done') return 'item is done';
	return active ? undefined : 'no live owner run';
}
