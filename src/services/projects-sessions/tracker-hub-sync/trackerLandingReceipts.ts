// @harness-uid u_jkomno4o5u
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { CheckReceipt, LandingRequest } from './trackerLandingQueue.types';

export const receiptSchema = `CREATE TABLE IF NOT EXISTS tracker_check_receipts (
repo TEXT NOT NULL, base TEXT NOT NULL, tree TEXT NOT NULL, head TEXT NOT NULL,
mode TEXT NOT NULL, host TEXT NOT NULL, check_count INTEGER NOT NULL,
request_id TEXT, recorded_at INTEGER NOT NULL,
PRIMARY KEY (repo, base, tree));`;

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
