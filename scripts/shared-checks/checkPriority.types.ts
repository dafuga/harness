// @harness-uid u_sbz3zzk4fx
import type { CheckPriority, CheckRequest } from './sharedCheck.types';

export interface PendingEntry {
	rowid: number;
	id: string;
	currentRank: number;
	basePriority: CheckPriority;
	request: CheckRequest;
}
