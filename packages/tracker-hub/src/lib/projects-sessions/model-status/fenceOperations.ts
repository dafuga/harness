import type { FenceRow, JobFenceOwner, JobFenceReply, JobFenceRequest } from './modelStatus.types';

export function fenceReply(
	row: FenceRow,
	allowed: boolean,
	extra?: { result?: string; reason?: string }
): JobFenceReply {
	return {
		allowed,
		owner: row.owner as JobFenceOwner,
		generation: Number(row.generation),
		expiresAt: Number(row.expires_at),
		...(row.holder ? { holder: String(row.holder) } : {}),
		...(extra?.result !== undefined ? { result: extra.result } : {}),
		...(extra?.reason !== undefined ? { reason: extra.reason } : {})
	};
}

function validateCursor(
	req: JobFenceRequest,
	actor: { dbId: string; maxSeq: number }
): string | undefined {
	if (req.db_id !== undefined && req.db_id !== actor.dbId) return 'stale db_id';
	if (req.cursor !== undefined && req.cursor < actor.maxSeq) return 'stale cursor';
	return undefined;
}

export function ensureFenceRow(
	sql: SqlStorage,
	job: string,
	defaultOwner: JobFenceOwner
): FenceRow {
	const found = sql
		.exec<FenceRow>(
			'SELECT job, owner, generation, holder, expires_at FROM job_fences WHERE job = ?',
			job
		)
		.toArray()[0];
	if (found) return found;
	const initial: FenceRow = {
		job,
		owner: defaultOwner,
		generation: 0,
		holder: null,
		expires_at: 0
	};
	sql.exec(
		'INSERT INTO job_fences(job, owner, generation, holder, expires_at) VALUES (?, ?, ?, NULL, 0)',
		initial.job,
		initial.owner,
		initial.generation
	);
	return initial;
}

function saveFenceRow(sql: SqlStorage, row: FenceRow): void {
	sql.exec(
		'UPDATE job_fences SET owner = ?, generation = ?, holder = ?, expires_at = ? WHERE job = ?',
		row.owner,
		row.generation,
		row.holder,
		row.expires_at,
		row.job
	);
}

function isLeaseValid(row: FenceRow, req: JobFenceRequest, now: number): boolean {
	return (
		req.generation === Number(row.generation) &&
		row.holder === req.holder &&
		Number(row.expires_at) > now
	);
}

export function applyFenceAcquire(
	sql: SqlStorage,
	row: FenceRow,
	req: JobFenceRequest,
	ctx: { dbId: string; maxSeq: number; now: number; ttlMs: number }
): JobFenceReply {
	const cursorError = validateCursor(req, ctx);
	if (cursorError) return fenceReply(row, false, { reason: cursorError });
	if (req.generation !== Number(row.generation)) {
		return fenceReply(row, false, { reason: 'stale generation' });
	}
	if (row.holder && row.holder !== req.holder && Number(row.expires_at) > ctx.now) {
		return fenceReply(row, false, { reason: 'lease held by another process' });
	}
	const next: FenceRow = {
		...row,
		generation: Number(row.generation) + 1,
		holder: req.holder,
		expires_at: ctx.now + ctx.ttlMs
	};
	saveFenceRow(sql, next);
	return fenceReply(next, true);
}

export function applyFenceRenew(
	sql: SqlStorage,
	row: FenceRow,
	req: JobFenceRequest,
	ctx: { dbId: string; maxSeq: number; now: number; ttlMs: number }
): JobFenceReply {
	const cursorError = validateCursor(req, ctx);
	if (cursorError) return fenceReply(row, false, { reason: cursorError });
	if (!isLeaseValid(row, req, ctx.now)) {
		return fenceReply(row, false, { reason: 'stale or expired lease' });
	}
	const next: FenceRow = { ...row, expires_at: ctx.now + ctx.ttlMs };
	saveFenceRow(sql, next);
	return fenceReply(next, true);
}

export function applyFenceRelease(
	sql: SqlStorage,
	row: FenceRow,
	req: JobFenceRequest
): JobFenceReply {
	if (req.generation !== Number(row.generation) || row.holder !== req.holder) {
		return fenceReply(row, false, { reason: 'stale lease holder' });
	}
	const next: FenceRow = { ...row, holder: null, expires_at: 0 };
	saveFenceRow(sql, next);
	return fenceReply(next, true);
}

export function applyFenceRecord(
	sql: SqlStorage,
	row: FenceRow,
	req: JobFenceRequest,
	now: number
): JobFenceReply {
	const existing = sql
		.exec<{
			result: string;
		}>(
			'SELECT result FROM job_fence_effects WHERE job = ? AND operation = ?',
			req.job,
			req.operation
		)
		.toArray()[0];
	if (existing) return fenceReply(row, true, { result: String(existing.result) });
	if (!isLeaseValid(row, req, now)) {
		return fenceReply(row, false, { reason: 'stale or expired lease' });
	}
	const result = req.result ?? 'ok';
	sql.exec(
		'INSERT INTO job_fence_effects(job, operation, generation, result, recorded_at) VALUES (?, ?, ?, ?, ?)',
		req.job,
		req.operation,
		Number(row.generation),
		result,
		now
	);
	return fenceReply(row, true, { result });
}
