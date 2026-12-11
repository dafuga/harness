// @harness-uid u_sbz3zzk4fx
import type { Database } from 'bun:sqlite';
import type { CheckRequest } from './sharedCheck.types';

export interface ClaimedSlotRun {
	runId: string;
	batch: CheckRequest[];
	locks: Database[];
}

export interface SlotLock {
	index: number;
	lock: Database;
}
