/** Pure rules of the TestFactory guard-electron step. Sizes are MiB of memory footprint. */
export const limits = {
	electronMiB: 4096,
	launchFreePercent: 35,
	brakeFreePercent: 20,
	renderMiB: 8192,
	sharedGroupShare: 0.6,
	heavyJobMiB: 2048,
	workerMiB: 3072,
	orphanMs: 120_000,
	previewMs: 7_200_000,
	lowMemoryMs: 120_000,
	alertEveryMs: 3_600_000
};

export interface Proc {
	pid: number;
	ppid: number;
	ageMs: number;
	command: string;
}
export interface Owner {
	pid: number;
	name: string;
}
export interface Lease {
	kind: 'test' | 'preview';
	item: string;
	owner: Owner | null;
	relayPid: number;
	supervisorPid: number | null;
	electronPid: number | null;
	startedAt: number;
}

const electronPath = /^(\/.*?\/node_modules\/electron\/dist\/(?:electron|Electron\.app\/Contents\/(?:MacOS\/Electron|Frameworks\/.*?\/MacOS\/Electron[^/]*?)))(?=\s+-|\s+\/|\s*$)/;

/** A test Electron is one run from a project's node_modules. Installed apps never match. */
export function isTestElectron(command: string): boolean {
	const path = electronPath.exec(command)?.[1];
	// A space before `-` or `/` means the path is only an argument of another program.
	return !!path && !/\s[-/]/.test(path) && !path.startsWith('/Applications/') && !path.includes('/../');
}

export function tree(processes: Proc[], root: number): number[] {
	const ids = [root];
	for (let at = 0; at < ids.length; at++)
		for (const p of processes) if (p.ppid === ids[at] && !ids.includes(p.pid)) ids.push(p.pid);
	return ids;
}

/** Electron processes whose parent is not itself a test Electron. */
export function electronRoots(processes: Proc[]): Proc[] {
	const all = new Set(processes.filter((p) => isTestElectron(p.command)).map((p) => p.pid));
	return processes.filter((p) => all.has(p.pid) && !all.has(p.ppid));
}

export function total(ids: number[], footprints: Map<number, number>): number {
	return ids.reduce((sum, id) => sum + (footprints.get(id) ?? 0), 0);
}

export function launchRefusal(freePercent: number, floor: number, render: number | null) {
	if (freePercent < floor)
		return `only ${freePercent}% memory is free; a test Electron needs ${floor}%. Run it on the NUC under xvfb.`;
	if (render !== null)
		return `process ${render} holds over ${limits.renderMiB} MiB and counts as the one heavy job. Run Electron on the NUC.`;
	return null;
}

/** The single process big enough to be the heavy job by itself, such as a video render. */
export function renderProcess(footprints: Map<number, number>, skip: number[] = []): number | null {
	for (const [pid, mib] of footprints) if (mib >= limits.renderMiB && !skip.includes(pid)) return pid;
	return null;
}

export function heavyBrake(input: {
	freePercent: number;
	totalMiB: number;
	sharedGroupMiB: number;
	render: number | null;
}): string | null {
	if (input.freePercent < limits.brakeFreePercent)
		return `Memory brake: ${input.freePercent}% free, under ${limits.brakeFreePercent}%`;
	if (input.sharedGroupMiB >= input.totalMiB * limits.sharedGroupShare)
		return `Memory brake: the tmux group holds ${Math.round(input.sharedGroupMiB / 1024)} GiB`;
	if (input.render !== null)
		return `Memory brake: process ${input.render} is already the heavy job`;
	return null;
}

/** Once under half the memory is free, allow only the large workers that fit above the floor. */
export function workerCap(freeBytes: number, totalBytes: number): number {
	if (freeBytes >= totalBytes / 2) return Number.POSITIVE_INFINITY;
	const spare = freeBytes - (totalBytes * limits.brakeFreePercent) / 100;
	return Math.max(1, Math.floor(spare / (limits.workerMiB * 1024 * 1024)));
}
