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
