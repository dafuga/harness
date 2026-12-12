// @harness-uid u_ymrcybx25k

export interface DockerTaskWorkspace {
	cwd: string;
	image: string;
	signal: AbortSignal;
}

export interface DockerTaskCreate {
	cwd: string;
	image: string;
	owner: string;
	user: string;
}

export interface DockerTaskDaemon {
	env: Record<string, string | undefined>;
	host: string;
	id: string;
}

interface DockerLaunchIdentity {
	owner: string;
	cwd: string;
	host: string;
	daemonId: string;
	pid: number;
	startedAt: string;
	containerId?: string;
}

export interface DockerBindLaunch extends DockerLaunchIdentity {
	version: 1;
}

export interface DockerVolumeLaunch extends DockerLaunchIdentity {
	version: 2;
	stage: 'volume' | 'storage' | 'task';
	storageId?: string;
}

export type DockerTaskLaunch = DockerBindLaunch | DockerVolumeLaunch;

export interface DockerVolumeResources {
	volume: boolean;
	storage?: string;
	task?: string;
}

export interface MockManagedTask {
	mode: 'MOCK';
	provider: 'claude' | 'codex';
	task: string;
	owner: string;
	worktree: string;
	container: string;
}

export interface MockManagedMachine {
	run(task: string, signal: AbortSignal): Promise<string>;
	active(): MockManagedTask[];
	finish(owner: string, result: string | Error): boolean;
}

export interface PendingMockTask {
	handles: MockManagedTask;
	settle(result: string | Error): void;
}
