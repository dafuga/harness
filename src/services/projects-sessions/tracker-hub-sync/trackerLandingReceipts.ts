// @harness-uid u_jkomno4o5u
import { z } from 'zod';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { CheckReceipt, LandingRequest } from './trackerLandingQueue.types';

const sha = z.string().regex(/^[a-f0-9]{40}$/);

/** Wire shape of one passing shared-check receipt, as recorded on the hub. */
export const checkReceipt = z.object({
	base: sha,
	tree: sha,
	head: sha,
	mode: z.enum(['focused', 'release']),
	host: z.string().min(1),
	checkCount: z.int().positive(),
	requestId: z.string().max(120).optional(),
	recordedAt: z.int().nonnegative()
});

/** Wire shape of one durable terminal landing failure receipt. */
export const landingFailure = z.object({
	repo: z.string(),
	pr: z.int().positive(),
	head: sha,
	base: sha.optional(),
	host: z.string().min(1),
	runnerRevision: z.string().min(1).max(80),
	prerequisite: z.string().min(1).max(80),
	prerequisiteStatus: z.enum(['live', 'ignored', 'missing']),
	owner: z.string().min(1),
	detail: z.string(),
	itemId: z.string(),
	recordedAt: z.int().nonnegative()
});

/** Decision the landing authority returns for queue, receipt and failure requests. */
export const landingDecision = z.object({
	allowed: z.boolean(),
	holders: z.array(z.string()).optional(),
	reason: z.string(),
	freezeTicket: z.uuid().optional(),
	pinned: z.object({ ticket: z.uuid(), base: sha, head: sha }).nullish(),
	receipt: checkReceipt.nullish(),
	failure: landingFailure.nullish()
});

export const receiptSchema = `CREATE TABLE IF NOT EXISTS tracker_check_receipts (
repo TEXT NOT NULL, base TEXT NOT NULL, tree TEXT NOT NULL, head TEXT NOT NULL,
mode TEXT NOT NULL, host TEXT NOT NULL, check_count INTEGER NOT NULL,
request_id TEXT, recorded_at INTEGER NOT NULL,
PRIMARY KEY (repo, base, tree));`;

export const failureReceiptSchema = `CREATE TABLE IF NOT EXISTS tracker_landing_failures (
repo TEXT NOT NULL, pr INTEGER NOT NULL, head TEXT NOT NULL, base TEXT,
host TEXT NOT NULL, runner_revision TEXT NOT NULL,
prerequisite TEXT NOT NULL, prerequisite_status TEXT NOT NULL,
owner TEXT NOT NULL, detail TEXT NOT NULL, item_id TEXT NOT NULL,
recorded_at INTEGER NOT NULL,
PRIMARY KEY (repo, pr, head, prerequisite));`;

/** One durable terminal landing failure: who ran it, on which candidate, and who owns the blocker. */
export interface LandingFailureReceipt {
	repo: string;
	pr: number;
	head: string;
	base?: string;
	host: string;
	runnerRevision: string;
	prerequisite: string;
	prerequisiteStatus: 'live' | 'ignored' | 'missing';
	owner: string;
	detail: string;
	itemId: string;
	recordedAt: number;
}

export function recordLandingFailure(
	db: TrackerPersistenceService['database'],
	receipt: Omit<LandingFailureReceipt, 'recordedAt'>,
	time: number
): {
	result: { allowed: boolean; reason: string };
	first: boolean;
	receipt: LandingFailureReceipt;
} {
	const existing = db
		.prepare(
			'SELECT 1 FROM tracker_landing_failures WHERE repo = ? AND pr = ? AND head = ? AND prerequisite = ?'
		)
		.get(receipt.repo, receipt.pr, receipt.head, receipt.prerequisite);
	db.prepare(
		`INSERT INTO tracker_landing_failures(repo,pr,head,base,host,runner_revision,prerequisite,prerequisite_status,owner,detail,item_id,recorded_at)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
		ON CONFLICT(repo,pr,head,prerequisite) DO UPDATE SET
			base=excluded.base, host=excluded.host, runner_revision=excluded.runner_revision,
			prerequisite_status=excluded.prerequisite_status, owner=excluded.owner,
			detail=excluded.detail, recorded_at=excluded.recorded_at`
	).run(
		receipt.repo,
		receipt.pr,
		receipt.head,
		receipt.base ?? null,
		receipt.host,
		receipt.runnerRevision,
		receipt.prerequisite,
		receipt.prerequisiteStatus,
		receipt.owner,
		receipt.detail,
		receipt.itemId,
		time
	);
	return {
		result: {
			allowed: true,
			reason: existing
				? `landing failure already recorded for ${receipt.prerequisite}`
				: `landing failure recorded from ${receipt.host}`
		},
		first: !existing,
		receipt: { ...receipt, recordedAt: time }
	};
}

export function landingFailureExists(
	db: TrackerPersistenceService['database'],
	key: { repo: string; pr: number; head: string; prerequisite: string }
): boolean {
	return Boolean(
		db
			.prepare(
				'SELECT 1 FROM tracker_landing_failures WHERE repo = ? AND pr = ? AND head = ? AND prerequisite = ?'
			)
			.get(key.repo, key.pr, key.head, key.prerequisite)
	);
}

export function lookupLandingFailure(
	db: TrackerPersistenceService['database'],
	repo: string,
	head: string
): LandingFailureReceipt | undefined {
	const row = db
		.prepare(
			`SELECT repo, pr, head, base, host, runner_revision AS runnerRevision,
			prerequisite, prerequisite_status AS prerequisiteStatus, owner, detail,
			item_id AS itemId, recorded_at AS recordedAt
			FROM tracker_landing_failures WHERE repo = ? AND head = ? ORDER BY recorded_at DESC LIMIT 1`
		)
		.get(repo, head) as (Omit<LandingFailureReceipt, 'base'> & { base: string | null }) | undefined;
	if (!row) return undefined;
	const { base, ...rest } = row;
	return { ...rest, ...(base ? { base } : {}) };
}

export function recordLandingReceipt(
	db: TrackerPersistenceService['database'],
	req: LandingRequest,
	node: string,
	time: number
) {
	if (!req.base || !req.tree || !req.head || !req.mode || !req.checkCount)
		return {
			result: { allowed: false, reason: 'check receipt requires base, tree, head and mode' }
		};
	db.prepare(
		`INSERT INTO tracker_check_receipts(repo,base,tree,head,mode,host,check_count,request_id,recorded_at)
		VALUES(?,?,?,?,?,?,?,?,?)
		ON CONFLICT(repo,base,tree) DO UPDATE SET
			head=excluded.head, mode=excluded.mode, host=excluded.host,
			check_count=excluded.check_count, request_id=excluded.request_id, recorded_at=excluded.recorded_at`
	).run(
		req.repo,
		req.base,
		req.tree,
		req.head,
		req.mode,
		node,
		req.checkCount,
		req.requestId ?? null,
		time
	);
	const receipt: CheckReceipt = {
		base: req.base,
		tree: req.tree,
		head: req.head,
		mode: req.mode,
		host: node,
		checkCount: req.checkCount,
		...(req.requestId ? { requestId: req.requestId } : {}),
		recordedAt: time
	};
	return {
		result: { allowed: true, reason: `shared check receipt recorded from ${node}`, receipt }
	};
}

export function lookupLandingReceipt(
	db: TrackerPersistenceService['database'],
	req: LandingRequest
) {
	if (!req.base || !req.tree)
		return { result: { allowed: false, reason: 'receipt lookup requires base and tree' } };
	const row = db
		.prepare(
			`SELECT base, tree, head, mode, host, check_count AS checkCount,
			request_id AS requestId, recorded_at AS recordedAt
			FROM tracker_check_receipts WHERE repo = ? AND base = ? AND tree = ?`
		)
		.get(req.repo, req.base, req.tree) as
		| (Omit<CheckReceipt, 'requestId'> & { requestId: string | null })
		| undefined;
	if (!row)
		return {
			result: { allowed: false, reason: 'no passing shared check receipt for this tree and base' }
		};
	const receipt: CheckReceipt = {
		base: row.base,
		tree: row.tree,
		head: row.head,
		mode: row.mode,
		host: row.host,
		checkCount: row.checkCount,
		...(row.requestId ? { requestId: row.requestId } : {}),
		recordedAt: row.recordedAt
	};
	return {
		result: {
			allowed: true,
			reason: `reused passing shared check receipt from ${receipt.host}`,
			receipt
		}
	};
}
