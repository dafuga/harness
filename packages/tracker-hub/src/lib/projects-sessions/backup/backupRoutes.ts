import { BackupServerFactory } from './backupVerify';
import type { BackupAdminDeps } from './backupInternal.types';
import type { TrackerBackupCadence } from './backupTypes';
import { readLatestBackupPointer } from './backupWriter';

export type { BackupAdminDeps };

/**
 * Self-contained admin HTTP handler for /admin/backup/* routes, ready for B1 shared router wiring.
 * Returns null if the path does not belong to /admin/backup/*.
 */
export async function routeAdminBackup(
	deps: BackupAdminDeps,
	method: string,
	path: string,
	body: string
): Promise<Response | null> {
	if (!path.startsWith('/admin/backup')) return null;
	if (method === 'GET' && path === '/admin/backup/status') {
		return jsonResponse(200, await deps.runner.status());
	}
	if (method === 'POST' && path === '/admin/backup/run') {
		const cadence = parseCadence(body);
		if (!cadence) return jsonResponse(400, { error: 'cadence must be hourly or daily' });
		const outcome = await deps.runner.runCadence(cadence);
		return jsonResponse(200, { ok: true, cadence, outcome });
	}
	if (method === 'POST' && path === '/admin/backup/verify') {
		return await handleVerify(deps, body);
	}
	return jsonResponse(404, { error: 'not found' });
}

async function handleVerify(deps: BackupAdminDeps, body: string): Promise<Response> {
	const cadence = parseCadence(body);
	if (!cadence) return jsonResponse(400, { error: 'cadence must be hourly or daily' });
	try {
		const pointer = await readLatestBackupPointer(deps.bucket, cadence, deps.prefix ?? '');
		if (!pointer) return jsonResponse(404, { error: `no ${cadence} backup found` });
		const object = await deps.bucket.get(pointer.key);
		if (!object) {
			console.error('Tracker backup verification failed', cadence);
			return jsonResponse(404, { error: 'missing backup object' });
		}
		const snapshot = await BackupServerFactory.open(await object.text(), pointer);
		return jsonResponse(200, {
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
		return jsonResponse(422, { error: 'backup verification failed' });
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

function jsonResponse(status: number, payload: unknown): Response {
	return new Response(JSON.stringify(payload), {
		status,
		headers: { 'content-type': 'application/json; charset=utf-8' }
	});
}
