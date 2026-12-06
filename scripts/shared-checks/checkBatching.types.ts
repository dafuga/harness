// @harness-uid u_sbz3zzk4fx
import type { SharedCheck } from './sharedCheck.types';

export interface BatchDescriptor {
	key: string;
	limit: number;
	prefix: string[];
	target: string;
	cwd: string;
	browser: boolean;
}

export interface CheckGroup {
	descriptor?: Omit<BatchDescriptor, 'target'>;
	targets: string[];
	checks: SharedCheck[];
}
