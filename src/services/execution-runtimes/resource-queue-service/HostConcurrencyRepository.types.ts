// @harness-uid u_n3chscdtuq
export interface HostAdmissionSample {
	cores: number;
	load: number;
	totalMB: number;
	availableMB: number;
	pressure: string;
	swapMB: number | null;
}

export interface HostConcurrencyState {
	sample?: HostAdmissionSample;
	sampledAt?: number;
	overloadSince?: number;
	lastAdmission?: number;
	target: number;
	reason?: string;
	launcher?: { count: number; at: number };
	modules: Record<string, { pid: number; startedAt: string; at: number }>;
}
