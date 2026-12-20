// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';

export type FileStamp = { ino: number; mtimeMs: number; size: number };

export type ScanCache = {
	checked: Map<string, FileStamp>;
	launchItems: Map<string, string | undefined>;
};

export type ScanWindowTarget = {
	session: string;
	identity: string;
	key: string;
	offset: number;
	launchKey: string;
};

export type ScanWindowContext = {
	store: TrackerPersistenceService;
	now: number;
	launchItems: Map<string, string | undefined>;
};
