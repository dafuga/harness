import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import type { MacStartPermitRelay } from '../protocol/macStartPermits';
import type { JobFence } from './jobFence';
export type JobState = {
	owner: string;
	generation: number;
	holder: string;
	expires: number;
};
export type MacLease = {
	holder: string;
	generation: number;
	expires: number;
};
export type MacAuth = {
	peer: string;
	owner: string;
	generation: number;
};
export type JobDecision = {
	allowed: boolean;
	generation: number;
	expiresAt: number;
	result?: string;
};
export type JobInput = Record<string, unknown>;
export type WorkerJob<T> = (sql: SqlStorage, now: number, generation: number) => T;
export type MacJob<T> = (sql: SqlStorage, now: number, lease: MacLease) => T;
export type StartSample = {
	at?: string;
	held?: boolean;
	offline?: boolean;
	status?: string;
	start_hold?: string;
	runner?: {
		enabled?: boolean;
		automatic_enabled?: boolean;
		capacity?: { freeSlots?: number };
		held?: boolean;
	};
	resources?: {
		load?: number[];
		cores?: number;
		ram?: { available_pct?: number; pressure?: string };
	};
};
export type StartRequest = { peer: string; automatic: boolean; id: string; token: string };
export type JobStore = TrackerHubStore & {
	jobs: JobFence;
	startsRelay?: MacStartPermitRelay;
};
