// @harness-uid u_utmorzeusn
export interface CosProcess {
	pid: number;
	parent: number;
	command: string;
}

export interface CosRegistryEntry {
	sessionId?: string;
	cwd?: string;
	kind?: string;
}
