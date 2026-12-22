import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { BackupServerFactory } from './BackupServerFactory.verify';
import type { BackupAdminDeps } from './backupInternal.types';
import type { TrackerBackupCadence } from './backupTypes';
import { readLatestBackupPointer } from './backupWriter';
import type { BackupCaller, BackupRequest } from './BackupServerFactory.types';

export type { BackupAdminDeps };

// 3. Private JSON, never cached.
const { json, refuse } = respond({
	refusals: {
		unauthorized: [401, 'unauthorized'],
		inactive: [503, 'job inactive'],
		unbound: [503, 'backup binding missing'],
		cadence: [400, 'cadence must be hourly or daily'],
		route: [404, 'not found'],
		object: [404, 'missing backup object'],
		verification: [422, 'backup verification failed']
	}
});

/** 1. check-admin-key: only an admin key that is not revoked may run or verify a backup. */
export function checkAdminKey(caller: BackupCaller, isRevoked: (key: string) => boolean): boolean {
	return !!caller && caller.verified === 'admin' && !isRevoked(caller.key);
}

/** BackupServerFactory: /admin/backup/*, from the admin key to the reply. */
export async function serveAdminBackup(request: BackupRequest): Promise<Response> {
	if (!checkAdminKey(request.caller, request.isRevoked)) return refuse('unauthorized');
	if (!request.active()) return refuse('inactive');
	const deps = request.deps();
	if (!deps) return refuse('unbound');
	const reply = await routeAdminBackup(deps, request.method, request.path, request.body);
	return reply ?? refuse('route');
}

/**
 * The routes behind the admin key. Returns null if the path does not belong to /admin/backup/*.
 */
export async function routeAdminBackup(
	deps: BackupAdminDeps,
	method: string,
	path: string,
	body: string
): Promise<Response | null> {
	if (!path.startsWith('/admin/backup')) return null;
	if (method === 'GET' && path === '/admin/backup/status') {
		return json(await deps.runner.status());
	}
	if (method === 'POST' && path === '/admin/backup/run') {
		const cadence = parseCadence(body);
		if (!cadence) return refuse('cadence');
		const outcome = await deps.runner.runCadence(cadence);
		return json({ ok: true, cadence, outcome });
	}
	if (method === 'POST' && path === '/admin/backup/verify') {
		return await handleVerify(deps, body);
	}
	return refuse('route');
}

/** 2. verify-backup-and-restore, the verify side: version, checksum, counts and pointer. */
async function handleVerify(deps: BackupAdminDeps, body: string): Promise<Response> {
	const cadence = parseCadence(body);
	if (!cadence) return refuse('cadence');
	try {
		const pointer = await readLatestBackupPointer(deps.bucket, cadence, deps.prefix ?? '');
		if (!pointer) return json({ error: `no ${cadence} backup found` }, 404);
		const object = await deps.bucket.get(pointer.key);
		if (!object) {
			console.error('Tracker backup verification failed', cadence);
			return refuse('object');
		}
		const snapshot = await BackupServerFactory.open(await object.text(), pointer);
		return json({
			ok: true,
			cadence,
			snapshotId: snapshot.snapshotId,
			db_id: snapshot.db_id,
			maxSeq: snapshot.cursor.maxSeq,
			counts: snapshot.counts,
			checksum: snapshot.checksum
		});
	} catch {
		console.error('Tracker backup verification failed', cadence);
		return refuse('verification');
	}
}

function parseCadence(body: string): TrackerBackupCadence | null {
	try {
		const parsed = JSON.parse(body || '{}') as { cadence?: unknown };
		return parsed.cadence === 'hourly' || parsed.cadence === 'daily' ? parsed.cadence : null;
	} catch {
		return null;
	}
}
