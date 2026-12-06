// @harness-uid u_rblaovqgl5
import type { TrackerManagedReceipt } from './trackerManagedHostLauncher.types';

export interface TrackerRemoteTips {
	heads: string[];
	/** The commits each remote's HEAD names. */
	defaults: string[];
}

/** One live remote read per repository in a sweep. */
export type TrackerRemoteCache = Map<string, Promise<TrackerRemoteTips>>;

export interface TrackerWorktreeReclaimTarget {
	/** The attempt directory. */
	path: string;
	repositories: readonly string[];
	remotes: TrackerRemoteCache;
}

export interface TrackerWorktreeSession {
	tmux: string;
	/** Asked again just before removal, since git reads of a large checkout take a while. */
	stillReleased(): boolean;
	receipt: Pick<TrackerManagedReceipt, 'node' | 'tmux' | 'socket'>;
}
