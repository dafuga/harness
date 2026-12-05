// @harness-uid u_sbz3zzk4fx
import type { SharedCheck } from './sharedCheck.types';

export interface BoundRepository {
	name: string;
	setup: SharedCheck[];
	checks: (base: string) => SharedCheck[];
}
