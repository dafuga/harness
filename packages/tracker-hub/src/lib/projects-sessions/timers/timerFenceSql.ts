import type {
	EffectRow,
	FenceRow,
	JobFenceReply,
	JobFenceRequest,
	JobFenceState,
	JobOwnerRole,
	JobOwnerSwitchReply,
	JobOwnerSwitchRequest
} from './timerFence.types';

export function readFenceRow(sql: SqlStorage, job: string): JobFenceState {
	const row = sql
		.exec<FenceRow>(
			'SELECT job, owner_role, generation, holder, expires_at FROM job_fences WHERE job = ?',
			job
		)
		.toArray()[0];
	if (!row) {
		return { job, ownerRole: 'off', generation: 0, holder: null, expiresAt: 0 };
	}
	return {
		job: row.job,
		ownerRole: row.owner_role as JobOwnerRole,
		generation: Number(row.generation),
		holder: row.holder,
		expiresAt: Number(row.expires_at)
	};
}

export function writeFenceRow(sql: SqlStorage, state: JobFenceState): void {
	sql.exec(
		`INSERT INTO job_fences(job, owner_role, generation, holder, expires_at)
		 VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT(job) DO UPDATE SET
		   owner_role = excluded.owner_role,
		   generation = excluded.generation,
		   holder = excluded.holder,
		   expires_at = excluded.expires_at`,
		state.job,
		state.ownerRole,
		state.generation,
		state.holder,
		state.expiresAt
	);
}

export function readRecordedEffect(
	sql: SqlStorage,
	job: string,
	operation: string
): string | undefined {
	const row = sql
		.exec<EffectRow>(
			'SELECT result FROM job_fence_effects WHERE job = ? AND operation = ?',
			job,
			operation
		)
		.toArray()[0];
	return row?.result;
}

export function insertEffect(
	sql: SqlStorage,
	entry: {
		job: string;
		operation: string;
		owner: string;
		generation: number;
		result: string;
		now: number;
	}
): void {
	sql.exec(
		`INSERT INTO job_fence_effects(job, operation, owner, generation, result, recorded_at)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		entry.job,
		entry.operation,
		entry.owner,
		entry.generation,
		entry.result,
		entry.now
	);
}

export function switchOwner(
	sql: SqlStorage,
	request: JobOwnerSwitchRequest,
	now: number
): JobOwnerSwitchReply {
	const current = readFenceRow(sql, request.job);
	if (request.generation !== current.generation) {
		return {
			ok: false,
			owner: current.ownerRole,
			generation: current.generation,
			error: 'stale generation'
		};
	}
	if (current.holder !== null && current.expiresAt > now) {
		return {
			ok: false,
			owner: current.ownerRole,
			generation: current.generation,
			error: 'active lease not released or expired'
		};
	}
	const next: JobFenceState = {
		job: request.job,
		ownerRole: request.owner,
		generation: current.generation + 1,
		holder: null,
		expiresAt: 0
	};
	writeFenceRow(sql, next);
	return { ok: true, owner: next.ownerRole, generation: next.generation };
}

export function applyMacFence(
	sql: SqlStorage,
	request: JobFenceRequest,
	ctx: { now: number; ttlMs: number; dbId: string; maxSeq: number }
): JobFenceReply {
	const current = readFenceRow(sql, request.job);
	if (request.action === 'acquire') return macAcquire(sql, current, request, ctx);
	if (request.action === 'renew') return macRenew(sql, current, request, ctx);
	if (request.action === 'release') return macRelease(sql, current, request);
	return macRecord(sql, current, request, ctx.now);
}

function macAcquire(
	sql: SqlStorage,
	current: JobFenceState,
	request: JobFenceRequest,
	ctx: { now: number; ttlMs: number; dbId: string; maxSeq: number }
): JobFenceReply {
	const denied = { allowed: false, generation: current.generation, expiresAt: current.expiresAt };
	if (current.ownerRole !== 'mac' || request.generation !== current.generation) return denied;
	if (request.db_id !== ctx.dbId || request.cursor !== ctx.maxSeq) return denied;
	if (current.holder !== null && current.expiresAt > ctx.now) return denied;
	const next: JobFenceState = {
		...current,
		generation: current.generation + 1,
		holder: request.owner,
		expiresAt: ctx.now + ctx.ttlMs
	};
	writeFenceRow(sql, next);
	return { allowed: true, generation: next.generation, expiresAt: next.expiresAt };
}

function macRenew(
	sql: SqlStorage,
	current: JobFenceState,
	request: JobFenceRequest,
	ctx: { now: number; ttlMs: number; dbId: string; maxSeq: number }
): JobFenceReply {
	const denied = { allowed: false, generation: current.generation, expiresAt: current.expiresAt };
	if (current.ownerRole !== 'mac' || current.holder !== request.owner) return denied;
	if (request.generation !== current.generation || current.expiresAt <= ctx.now) return denied;
	if (request.db_id !== ctx.dbId || request.cursor !== ctx.maxSeq) return denied;
	const expiresAt = ctx.now + ctx.ttlMs;
	writeFenceRow(sql, { ...current, expiresAt });
	return { allowed: true, generation: current.generation, expiresAt };
}

function macRelease(
	sql: SqlStorage,
	current: JobFenceState,
	request: JobFenceRequest
): JobFenceReply {
	if (current.holder !== request.owner || request.generation !== current.generation) {
		return { allowed: false, generation: current.generation, expiresAt: current.expiresAt };
	}
	writeFenceRow(sql, { ...current, holder: null, expiresAt: 0 });
	return { allowed: true, generation: current.generation, expiresAt: 0 };
}

function macRecord(
	sql: SqlStorage,
	current: JobFenceState,
	request: JobFenceRequest,
	now: number
): JobFenceReply {
	const denied = { allowed: false, generation: current.generation, expiresAt: current.expiresAt };
	if (current.ownerRole !== 'mac' || current.holder !== request.owner) return denied;
	if (request.generation !== current.generation || current.expiresAt <= now) return denied;
	const existing = readRecordedEffect(sql, request.job, request.operation);
	if (existing !== undefined) return { ...denied, result: existing };
	const result = request.result ?? 'ok';
	insertEffect(sql, {
		job: request.job,
		operation: request.operation,
		owner: request.owner,
		generation: current.generation,
		result,
		now
	});
	return { allowed: true, generation: current.generation, expiresAt: current.expiresAt, result };
}
