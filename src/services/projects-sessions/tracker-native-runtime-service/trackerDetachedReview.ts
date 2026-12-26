// @harness-uid u_bl6xl2h4a3
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { resolveUpstreamId } from './trackerDependencyWaits';
import type {
	DetachedCheckHandoff,
	DetachedCheckRecord,
	NotedSharedCheck
} from './trackerDetachedChecks.types';

const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const resultNote = new RegExp(
	`^Shared check (passed|failed|cancelled) on \\S+ for ([a-f0-9]{40}) \\(request (${uuid})\\)`,
	'i'
);
const reviewNote =
	/^Review (approved|changes requested): (?:PR #(\d+) )?at ([a-f0-9]{40}) by (.+?)\.?$/i;
const pendingReviewWord =
	/(?:\b(Chief of Staff|[\w-]+)(?:['’]s)?\s+)?\breview\b(?!\s+(?:attached|passed|approved|complete|completed|done)\b)/i;
const unnamed = /^(?:Waiting|Awaiting|Pending|Then|And|The|Code|Peer|Parent|Owner)$/;

/** The word naming a pending review in a blocked reason, or an empty string when unnamed. */
export function reviewerToken(text: string): string | undefined {
	const match = pendingReviewWord.exec(text);
	return match ? (match[1] ?? '') : undefined;
}

/** A named person or item id stays the reviewer. An unnamed review belongs to the owner. */
export function resolveReviewer(
	database: SqliteDatabase,
	token: string | undefined,
	owner: string
): string | null {
	if (token === undefined) return null;
	if (/^[A-Z][a-z]/.test(token) && !unnamed.test(token)) return token;
	if (!/^[a-z0-9]{6,10}$/.test(token)) return owner;
	return /\d/.test(token) || resolveUpstreamId(database, token) ? token : owner;
}

/** The host whose session wrote the block: shared requests live in that host's queue. */
export function blockingNode(clocks: string | null): string | undefined {
	const { blocked_reason: clock } = JSON.parse(clocks ?? '{}') as { blocked_reason?: string };
	return /^\d{15}-\d{6}-(.+)$/.exec(clock ?? '')?.[1];
}

/** The newest replicated result for the exact request, whichever host ran it. */
export function notedSharedCheck(
	database: SqliteDatabase,
	record: Pick<DetachedCheckRecord, 'item_id' | 'request_id'>
): NotedSharedCheck | undefined {
	for (const text of notesNewestFirst(database, record.item_id)) {
		const match = resultNote.exec(text);
		if (match?.[3].toLowerCase() === record.request_id)
			return {
				shared: match[1].toLowerCase() as NotedSharedCheck['shared'],
				commit: match[2].toLowerCase()
			};
	}
	return undefined;
}

/** Why the named review still holds the item. Only an explicit approval of this head clears it. */
export function pendingReview(
	database: SqliteDatabase,
	record: Pick<DetachedCheckRecord, 'item_id' | 'pr' | 'head' | 'reviewer'>
): string | undefined {
	if (!record.reviewer) return undefined;
	const pr = record.pr ? `PR #${record.pr} ` : '';
	for (const text of notesNewestFirst(database, record.item_id)) {
		const match = reviewNote.exec(text.trim());
		if (!match || !reviewMatches(match, record)) continue;
		if (match[1].toLowerCase() === 'approved') return undefined;
		return `${record.reviewer} requested changes on ${pr}at ${record.head}`;
	}
	return (
		`waiting on ${record.reviewer} review of ${pr}at ${record.head ?? 'an unpinned head'}. ` +
		`Clear it with the note "Review approved: ${pr}at <full head commit> by ${record.reviewer}"`
	);
}

function reviewMatches(
	match: RegExpExecArray,
	record: Pick<DetachedCheckRecord, 'item_id' | 'pr' | 'head' | 'reviewer'>
): boolean {
	return (
		(match[2] === undefined ? record.pr === null : Number(match[2]) === record.pr) &&
		match[3].toLowerCase() === record.head &&
		sameReviewer(match[4], record.reviewer!)
	);
}

function sameReviewer(left: string, right: string): boolean {
	const [short, long] = [left.trim().toLowerCase(), right.toLowerCase()].sort(
		(a, b) => a.length - b.length
	);
	return (
		short === long ||
		(/^[a-z0-9]{6,10}$/.test(short) && /^[a-z0-9]{10}$/.test(long) && long.startsWith(short))
	);
}

function notesNewestFirst(database: SqliteDatabase, itemId: string): string[] {
	const rows = database
		.prepare('SELECT text FROM item_notes WHERE item_id = ? ORDER BY hlc DESC')
		.all(itemId) as { text: string }[];
	return rows.map(({ text }) => text);
}

/** Dropping the head or reviewer from the wording never releases a recorded prerequisite. */
export function carriedPrerequisites(
	parsed: DetachedCheckHandoff,
	reviewer: string | null,
	existing: DetachedCheckRecord | undefined
) {
	const carried = existing ?? { pr: null, head: null, reviewer: null, queue_home: null };
	const samePr = parsed.pr === undefined || parsed.pr === carried.pr;
	return {
		head: parsed.head ?? (samePr ? carried.head : null),
		reviewer: reviewer ?? carried.reviewer,
		queueHome: carried.queue_home
	};
}

/** A reworded block can name a PR, head or reviewer that the recorded wait does not hold yet. */
export function addsPrerequisite(
	existing: DetachedCheckRecord,
	wanted: Omit<DetachedCheckHandoff, 'reviewer'> & { reviewer: string | null }
): boolean {
	const named: [unknown, unknown][] = [
		[wanted.pr, existing.pr],
		[wanted.head, existing.head],
		[wanted.reviewer, existing.reviewer]
	];
	return named.some(([next, held]) => Boolean(next) && next !== held);
}
