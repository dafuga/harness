import type { TrackerJobFenceRequest } from '../backup/backupTypes';
import type { TrackerBackupJobOwner } from '../backup/backupTypes';
import type { JobStore } from '../store/jobFence.types';
import { jobResult, recordJobResult } from '../store/jobFence';

/** Adapt one serialized DO invocation. Only B1 can select owners or grant Mac leases. */
export function workerAdapters(store: JobStore, sql: SqlStorage) {
	const stateOf = (job: string) => workerState(store, job);
	const fence = (request: TrackerJobFenceRequest) => {
		const { job, generation, operation, action, result } = request;
		const state = stateOf(job);
		const denied = { ...state, allowed: false };
		if (state.owner !== 'worker' || generation !== state.generation) return denied;
		if (action !== 'record')
			return { ...state, allowed: action === 'acquire' || action === 'release' };
		const prior =
			result === undefined
				? jobResult(sql, job, operation)
				: recordJobResult(sql, job, operation, result);
		if (prior === undefined) return { ...state, allowed: true };
		return {
			...state,
			allowed: job === 'backup',
			duplicate: true,
			reason: 'replayed',
			result: prior
		};
	};
	return {
		reviews: { fence, ownerOf: stateOf, setOwner: forbidden },
		models: modelFence(store, sql),
		backup: {
			status: async (job: string) => stateOf(job),
			fence: async (input: TrackerJobFenceRequest) => fence(input),
			setOwner: forbidden
		},
		timers: {
			run: store.jobs.run.bind(store.jobs),
			isWorkerOwned: (job: string) => stateOf(job).owner === 'worker',
			workerGeneration: (job: string) => store.jobs.run(job, (_sql, _now, current) => current),
			hasRecordedEffect: (job: string, operation: string) =>
				jobResult(sql, job, operation) !== undefined,
			recordWorkerEffect: (job: string, generation: number, operation: string, result: string) =>
				store.jobs.run(
					job,
					(db, _now, current) =>
						current === generation && recordJobResult(db, job, operation, result) === undefined
				) === true
		}
	};
}

function workerState(store: JobStore, job: string) {
	const generation = store.jobs.run(job, (_sql, _now, current) => current);
	const owner: TrackerBackupJobOwner = generation === undefined ? 'off' : 'worker';
	return { job, owner, generation: generation ?? 0, holder: null, expiresAt: 0 };
}

function forbidden(): never {
	throw new Error('Use the authenticated job owner route');
}

// Model publication can reject a version after admission. Commit its receipt only on success.
function modelFence(store: JobStore, sql: SqlStorage) {
	let pending: TrackerJobFenceRequest | undefined;
	const stateOf = (job: string) => workerState(store, job);
	return {
		stateOf,
		switchOwner: forbidden,
		fence(input: TrackerJobFenceRequest, actor: { owner: string }) {
			const { job, operation, generation, action } = input;
			const state = stateOf(job);
			const denied = { ...state, holder: undefined, allowed: false };
			if (actor.owner !== 'worker' || state.owner !== 'worker' || generation !== state.generation)
				return denied;
			if (action === 'acquire') return { ...denied, allowed: true };
			if (action !== 'record') return denied;
			if (jobResult(sql, job, operation) !== undefined) {
				const local = sql
					.exec('SELECT version FROM model_status_ops WHERE operation=?', operation)
					.toArray();
				return { ...denied, allowed: local.length === 1 };
			}
			pending = input;
			return { ...denied, allowed: true };
		},
		published() {
			if (pending) recordJobResult(sql, pending.job, pending.operation, 'published');
		}
	};
}
