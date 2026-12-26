// @harness-uid u_jkomno4o5u
import type { z } from 'zod';
import type {
	checkReceipt,
	landingDecision,
	mergeRequest,
	replayRequest
} from './trackerLandingQueue';
export type { LandingFailureReceipt } from './trackerLandingReceipts';
export type CheckReceipt = z.infer<typeof checkReceipt>;
export type LandingRequest = z.infer<typeof mergeRequest>;
export type LandingDecision = z.infer<typeof landingDecision>;
export interface Entry {
	ticket: string;
	id: string;
	node: string;
	repo: string;
	pr: number;
	phase: string;
	base: string | null;
	head: string | null;
}
export type ReplayRequest = z.infer<typeof replayRequest>;
export interface ReplayFreeze {
	repo: string;
	id: string;
	ticket: string;
	base: string;
	frozen_at: number;
}
