// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { reviewerToken } from './trackerDetachedReview';
import type { DetachedCheckHandoff, DetachedCheckRecord } from './trackerDetachedChecks.types';

export const detachedCheckAlertKind = 'detached-check';
const requestPattern =
	/waiting on shared checks?\s+([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/i;
const schema = `CREATE TABLE IF NOT EXISTS tracker_detached_checks (
	item_id TEXT PRIMARY KEY, owner TEXT NOT NULL, repo TEXT, pr INTEGER, head TEXT,
	request_id TEXT NOT NULL, queue_host TEXT, queue_home TEXT, github_run TEXT, reviewer TEXT,
	state TEXT NOT NULL DEFAULT 'waiting', recheck_at INTEGER, last_wakeup_key TEXT,
	last_alert_key TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);`;

/** The handoff prerequisites named by a blocked reason, when it is a detached-check wait. */
export function parseDetachedCheckHandoff(
	reason: string | null | undefined
): DetachedCheckHandoff | undefined {
	const text = reason ?? '';
	const requestId = requestPattern.exec(text)?.[1].toLowerCase();
	if (!requestId) return undefined;
	return Object.fromEntries(
		Object.entries({
			requestId,
			...pullRequest(text),
			head: pinnedHead(text),
			owner: handoffOwner(text),
			reviewer: reviewerToken(text)
		}).filter(([, value]) => value !== undefined)
	) as unknown as DetachedCheckHandoff;
}

/** The PR under check, named as `PR #n` or by its GitHub link, which also names the repository. */
function pullRequest(text: string): { pr?: number; repo?: string } {
	const link = /github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)\b/i.exec(text);
	const pr = prNumber(text);
	if (!link || (pr && pr !== Number(link[2]))) return { pr };
	return { pr: Number(link[2]), repo: link[1].toLowerCase() };
}

function prNumber(text: string): number | undefined {
	const pr = /\bPR #(\d+)\b/.exec(text)?.[1];
	return pr ? Number(pr) : undefined;
}

function pinnedHead(text: string): string | undefined {
	return /\b([a-f0-9]{40})\b/i.exec(text)?.[1].toLowerCase();
}

function handoffOwner(text: string): string | undefined {
	const owner = /then\s+(.+?)\s+merge\b/i.exec(text)?.[1] ?? /owner:\s*([^(,.;]+)/i.exec(text)?.[1];
	const trimmed = owner?.trim();
	if (trimmed) return trimmed;
	return undefined;
}

export function detachedCheckBlockReason(input: {
	requestId: string;
	pr?: number | null;
	reviewer?: string | null;
	owner: string;
}): string {
	const checks = input.pr ? ` and GitHub checks for PR #${input.pr}` : '';
	const review = input.reviewer ? ` and ${input.reviewer} review` : '';
	return `waiting on shared check ${input.requestId}${checks}${review}, then ${input.owner} merge`;
}

export function ensureDetachedCheckSchema(database: SqliteDatabase): void {
	database.exec(schema);
	const columns = database
		.prepare("SELECT name FROM pragma_table_info('tracker_detached_checks')")
		.all() as { name: string }[];
	if (!columns.some(({ name }) => name === 'reviewer'))
		database.exec('ALTER TABLE tracker_detached_checks ADD COLUMN reviewer TEXT');
}

export function getDetachedCheck(
	database: SqliteDatabase,
	itemId: string
): DetachedCheckRecord | undefined {
	ensureDetachedCheckSchema(database);
	return database.prepare('SELECT * FROM tracker_detached_checks WHERE item_id = ?').get(itemId) as
		| DetachedCheckRecord
		| undefined;
}

export function listActiveDetachedChecks(database: SqliteDatabase): DetachedCheckRecord[] {
	ensureDetachedCheckSchema(database);
	return database
		.prepare(
			`SELECT d.* FROM tracker_detached_checks d JOIN items i ON i.id = d.item_id
			WHERE d.state IN ('waiting', 'held') AND i.deleted = 0 AND i.status = 'blocked'
			ORDER BY d.created_at ASC, d.item_id ASC`
		)
		.all() as unknown as DetachedCheckRecord[];
}
