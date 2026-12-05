// @harness-uid u_bsvjwbzonk
import type { TrackerManagedCommand } from './trackerManagedHostLauncher.types';

export interface TrackerManagedPaths {
	/** The new attempt's private directory. */
	directory: string;
	script: string;
	briefPath: string;
	/** The fresh provider command, replaced when the attempt resumes a crashed one. */
	command: TrackerManagedCommand;
	now?: () => number;
}

export interface TrackerCheckoutPlace {
	cwd: string;
	detached: boolean;
	resumed: boolean;
}
