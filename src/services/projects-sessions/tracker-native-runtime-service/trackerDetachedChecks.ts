// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { DetachedCheckHandoff, DetachedCheckRecord } from './trackerDetachedChecks.types';

export const detachedCheckAlertKind = 'detached-check';
/**
 * Consumers checked before widening this pattern: backfill (record creation from a blocked
 * reason), the stall-retro gate (which must stay quiet for both the block transition and the
 * run-exit report), and wake/alert text. The check-handoff wording ("waiting on <owner>
 * shared-check handoff ...") must stay unmatched, so the request UUID must directly follow
 * "shared [qualifier] check(s)".
 */
const requestPattern =
	/\bwaiting\s+(?:on|for)\s+shared\s+(?:[a-z]+\s+)?checks?\s+([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/i;
const mergeHandoffPattern = /then\s+.+?\s+merge\b/i;
const noMergePattern =
	/\b(?:verification[\s-]*only|no[\s-]*merge(?:\s+authority)?|without\s+merge(?:\s+authority)?|pr[\s-]*only)\b/i;
const schema = `CREATE TABLE IF NOT EXISTS tracker_detached_checks (
	item_id TEXT PRIMARY KEY, owner TEXT NOT NULL, repo TEXT, pr INTEGER, head TEXT,
	verification_only INTEGER NOT NULL DEFAULT 0,
	request_id TEXT NOT NULL, queue_host TEXT, queue_home TEXT, github_run TEXT,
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
	const pr = prNumber(text);
	const head = pinnedHead(text);
	const owner = handoffOwner(text);
	const verificationOnly = isVerificationOnly(text);
	return {
		requestId,
		...(pr && { pr }),
		...(head && { head }),
		...(owner && { owner }),
		...(verificationOnly && { verificationOnly })
	};
}

/**
 * An explicit no-merge marker wins; a bare PR wait with no merge handoff wording is
 * verification-only. Only the canonical then-<owner>-merge phrase stays a merge handoff.
 */
function isVerificationOnly(text: string): boolean {
	if (noMergePattern.test(text)) return true;
	return !mergeHandoffPattern.test(text) && !/owner:\s*\S/i.test(text);
}

function prNumber(text: string): number | undefined {
	const pr = /\bPR #(\d+)\b/.exec(text)?.[1];
	return pr ? Number(pr) : undefined;
}

function pinnedHead(text: string): string | undefined {
	return /\b([a-f0-9]{40})\b/i.exec(text)?.[1].toLowerCase();
}

function handoffOwner(text: string): string | undefined {
	const owner =
		/then\s+(.+?)\s+merge\b/i.exec(text)?.[1] ??
		/verification[\s-]*only\s+for\s+(.+?)(?:\s*[(,.;]|$)/i.exec(text)?.[1] ??
		/owner:\s*([^(,.;]+)/i.exec(text)?.[1];
	const trimmed = owner?.trim();
	if (trimmed) return trimmed;
	return undefined;
}

export function detachedCheckBlockReason(input: {
	requestId: string;
	pr?: number | null;
	owner: string;
	verificationOnly?: boolean;
}): string {
	const checks = input.pr ? ` and GitHub checks for PR #${input.pr}` : '';
	if (input.verificationOnly)
		return `waiting on shared check ${input.requestId}${checks}, verification only for ${input.owner} (no merge authority)`;
	return `waiting on shared check ${input.requestId}${checks}, then ${input.owner} merge`;
}

export function ensureDetachedCheckSchema(database: SqliteDatabase): void {
	database.exec(schema);
	const columns = database.prepare('PRAGMA table_info(tracker_detached_checks)').all() as {
		name: string;
	}[];
	if (!columns.some(({ name }) => name === 'verification_only'))
		database.exec(
			'ALTER TABLE tracker_detached_checks ADD COLUMN verification_only INTEGER NOT NULL DEFAULT 0'
		);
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
