import type { BackupAdminDeps } from './backupInternal.types';

/** The caller the Worker's gate proved, or nothing. */
export type BackupCaller = { verified: string; key: string } | null | undefined;

export interface BackupRequest {
	caller: BackupCaller;
	isRevoked: (key: string) => boolean;
	/** The job fence: false while this hub does not own the backup job. */
	active: () => boolean;
	/** Read only after the key and the fence pass; null when the bucket is not bound. */
	deps: () => BackupAdminDeps | null;
	method: string;
	path: string;
	body: string;
}
