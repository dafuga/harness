// @harness-uid u_46eur7qage
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type {
	SharedCheckChainNode,
	SharedCheckDependencyInput,
	SharedCheckDependencyRecord,
	SharedCheckLeafResolution
} from './sharedCheckDependencyRecheck.types';

const dependencySchema = `
CREATE TABLE IF NOT EXISTS tracker_shared_check_dependencies (
	item_id TEXT PRIMARY KEY, owner TEXT NOT NULL, repo TEXT NOT NULL, pr INTEGER NOT NULL,
	head TEXT, upstream_item_id TEXT, upstream_pr INTEGER, base_branch TEXT NOT NULL DEFAULT 'main',
	blocked_base_sha TEXT, reason TEXT, state TEXT NOT NULL DEFAULT 'blocked',
	last_wakeup_key TEXT, last_recheck_main TEXT, last_recheck_status TEXT, held_reason TEXT,
	created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tracker_shared_check_wakeups (
	item_id TEXT NOT NULL, wakeup_key TEXT NOT NULL, outcome TEXT NOT NULL, recorded_at INTEGER NOT NULL,
	PRIMARY KEY (item_id, wakeup_key)
);`;

const itemRefPattern =
	/(?:waiting on|blocked (?:on|by)|shared-check dependency on)\s+(?:item\s+)?([a-z0-9]{6,10})\b/i;

export function ensureSharedCheckDependencySchema(database: SqliteDatabase): void {
	database.exec(dependencySchema);
}

/** Record a shared-check dependency block with a tracked owner and block the dependent item. */
export function recordSharedCheckDependencyBlock(
	store: TrackerPersistenceService,
	input: SharedCheckDependencyInput,
	now: number = Date.now()
): SharedCheckDependencyRecord {
	const meta = validateDependencyInput(input);
	ensureSharedCheckDependencySchema(store.database);
	return store.commitLocal(() => {
		upsertDependencyRow(store, input, { ...meta, now });
		const record = store.database
			.prepare('SELECT * FROM tracker_shared_check_dependencies WHERE item_id = ?')
			.get(input.itemId) as SharedCheckDependencyRecord;
		const headSuffix = input.head ? ` (${input.head})` : '';
		return {
			result: record,
			operation: {
				itemId: input.itemId,
				fields: {
					status: 'blocked',
					blocked_reason: meta.blockReason,
					'note+': `Tracked shared-check dependency on ${meta.upstreamLabel} for PR #${input.pr}${headSuffix} (owner: ${meta.owner}).`
				}
			}
		};
	});
}

function validateDependencyInput(input: SharedCheckDependencyInput) {
	const owner = input.owner.trim();
	const repo = input.repo.trim().toLowerCase();
	assertValidTarget(owner, repo, input);
	const trimmedBranch = input.baseBranch?.trim() ?? '';
	const baseBranch = trimmedBranch.length > 0 ? trimmedBranch : 'main';
	const upstreamLabel = formatUpstream(input.upstreamItemId, input.upstreamPr);
	const trimmedReason = input.reason?.trim() ?? '';
	const blockReason =
		trimmedReason.length > 0
			? trimmedReason
			: `shared-check dependency on ${upstreamLabel} for PR #${input.pr} (owner: ${owner})`;
	return { owner, repo, baseBranch, upstreamLabel, blockReason };
}

function assertValidTarget(owner: string, repo: string, input: SharedCheckDependencyInput) {
	if (!owner) throw new TypeError('Shared-check dependency block requires a tracked owner');
	if (!repo || !Number.isSafeInteger(input.pr) || input.pr <= 0)
		throw new TypeError('Shared-check dependency block requires a valid repo and PR number');
	if (!input.upstreamItemId && !input.upstreamPr)
		throw new TypeError('Shared-check dependency block requires an upstream item or PR');
}

function upsertDependencyRow(
	store: TrackerPersistenceService,
	input: SharedCheckDependencyInput,
	meta: { owner: string; repo: string; baseBranch: string; blockReason: string; now: number }
) {
	store.database
		.prepare(
			`INSERT INTO tracker_shared_check_dependencies(
				item_id, owner, repo, pr, head, upstream_item_id, upstream_pr, base_branch,
				blocked_base_sha, reason, state, last_wakeup_key, last_recheck_main,
				last_recheck_status, held_reason, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'blocked', NULL, NULL, NULL, NULL, ?, ?)
			ON CONFLICT(item_id) DO UPDATE SET
				owner = excluded.owner, repo = excluded.repo, pr = excluded.pr,
				head = excluded.head, upstream_item_id = excluded.upstream_item_id,
				upstream_pr = excluded.upstream_pr, base_branch = excluded.base_branch,
				blocked_base_sha = excluded.blocked_base_sha, reason = excluded.reason,
				state = 'blocked', held_reason = NULL, updated_at = excluded.updated_at`
		)
		.run(
			input.itemId,
			meta.owner,
			meta.repo,
			input.pr,
			input.head ?? null,
			input.upstreamItemId ?? null,
			input.upstreamPr ?? null,
			meta.baseBranch,
			input.blockedBaseSha ?? null,
			meta.blockReason,
			meta.now,
			meta.now
		);
}

export function listActiveSharedCheckDependencies(
	database: SqliteDatabase
): SharedCheckDependencyRecord[] {
	ensureSharedCheckDependencySchema(database);
	return database
		.prepare(
			`SELECT d.* FROM tracker_shared_check_dependencies d
			JOIN items i ON i.id = d.item_id
			WHERE d.state IN ('blocked', 'held') AND i.deleted = 0 AND i.status = 'blocked'
			ORDER BY d.created_at ASC, d.item_id ASC`
		)
		.all() as unknown as SharedCheckDependencyRecord[];
}

/** Walk shared-check and item dependency links with cycle protection to find the leaf blocker. */
export function resolveSharedCheckDependencyLeaf(
	database: SqliteDatabase,
	itemId: string
): SharedCheckLeafResolution {
	ensureSharedCheckDependencySchema(database);
	const chain = walkDependencyChain(database, itemId);
	const upstream = chain.slice(1);
	const leaf = upstream.at(-1) ?? null;
	const openLeaf = [...upstream].reverse().find((node) => node.status !== 'done') ?? null;
	return { chain, leaf, openLeaf };
}

function walkDependencyChain(database: SqliteDatabase, startId: string): SharedCheckChainNode[] {
	const visited = new Set<string>();
	const chain: SharedCheckChainNode[] = [];
	let currentId: string | null = startId;
	let pendingPr: number | null = null;
	while (currentId && !visited.has(currentId)) {
		visited.add(currentId);
		const row = readItemSummary(database, currentId);
		if (!row) break;
		const dep = readDependencyRow(database, currentId);
		const pr = pendingPr ?? (currentId === startId ? (dep?.pr ?? null) : null);
		chain.push({ itemId: row.id, pr, status: row.status, blockedReason: row.blocked_reason });
		const next = nextDependencyTarget(database, row, dep);
		if (!next) break;
		pendingPr = next.pr;
		currentId = next.itemId;
	}
	return chain;
}

function nextDependencyTarget(
	database: SqliteDatabase,
	row: { id: string; status: string; blocked_reason: string | null },
	dep: SharedCheckDependencyRecord | undefined
): { itemId: string; pr: number | null } | null {
	if (dep?.upstream_item_id) {
		const resolved = resolveItemPrefix(database, dep.upstream_item_id);
		if (resolved) return { itemId: resolved, pr: dep.upstream_pr ?? null };
	}
	if (row.status !== 'blocked' || !row.blocked_reason) return null;
	const match = itemRefPattern.exec(row.blocked_reason);
	if (!match) return null;
	const resolved = resolveItemPrefix(database, match[1].toLowerCase());
	return resolved ? { itemId: resolved, pr: null } : null;
}

function readItemSummary(database: SqliteDatabase, id: string) {
	return database
		.prepare('SELECT id, status, blocked_reason FROM items WHERE id = ? AND deleted = 0')
		.get(id) as { id: string; status: string; blocked_reason: string | null } | undefined;
}

function readDependencyRow(database: SqliteDatabase, id: string) {
	return database
		.prepare('SELECT * FROM tracker_shared_check_dependencies WHERE item_id = ?')
		.get(id) as SharedCheckDependencyRecord | undefined;
}

function resolveItemPrefix(database: SqliteDatabase, ref: string): string | null {
	const matches = database
		.prepare(
			`SELECT id FROM items WHERE deleted = 0 AND id LIKE ? || '%'
			ORDER BY (id = ?) DESC LIMIT 2`
		)
		.all(ref, ref) as { id: string }[];
	if (!matches.length) return null;
	return matches[0].id === ref || matches.length === 1 ? matches[0].id : null;
}

export function formatUpstream(itemId?: string | null, pr?: number | null): string {
	const short = itemId ? itemId.slice(0, 6) : null;
	if (short && pr) return `${short}/#${pr}`;
	return pr ? `#${pr}` : (short ?? 'upstream');
}

export function hasRecordedWakeup(
	database: SqliteDatabase,
	itemId: string,
	wakeupKey: string
): boolean {
	return Boolean(
		database
			.prepare('SELECT 1 FROM tracker_shared_check_wakeups WHERE item_id = ? AND wakeup_key = ?')
			.get(itemId, wakeupKey)
	);
}
