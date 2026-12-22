// @harness-uid u_sbz3zzk4fx

export interface SharedCheckE2eContainer {
	focus?: string;
	cpus: number;
	memoryMiB: number;
	image: string;
	suite: string;
	profile: string;
	seed: number;
}

export interface SharedCheck {
	id: string;
	command: string[];
	cwd?: string;
	timeoutMs?: number;
	browser?: boolean;
	e2eContainer?: SharedCheckE2eContainer;
}

export interface CheckPlan {
	mode: 'focused' | 'release' | 'unknown' | 'invalid';
	checks: SharedCheck[];
	importsChecked?: true;
	reason?: string;
	setup?: SharedCheck[];
	/** Set when this plan covers only part of a release. */
	parts?: string[];
}
