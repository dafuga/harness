// @harness-uid u_eoir6uobpv
import type { z } from 'zod';
import type { TrackerArtifact } from '../../../utils/projects-sessions/trackerPlanning.types';
import type { trackerBuildJob, trackerBuildJobRequest } from './trackerBuildJobWire';

export type TrackerBuildJob = z.infer<typeof trackerBuildJob>;
export type TrackerBuildJobRequest = z.infer<typeof trackerBuildJobRequest>;
export type TrackerBuildJobExchange = (
	request: TrackerBuildJobRequest,
	signal: AbortSignal
) => Promise<unknown>;

export interface TrackerBuildJobRunner {
	prepare(
		job: TrackerBuildJob,
		signal: AbortSignal
	): Promise<{ cwd: string; resume?: boolean; close?: () => Promise<void> }>;
	signedIn(cwd: string, signal: AbortSignal): Promise<boolean>;
	available?(job: TrackerBuildJob, cwd: string, signal: AbortSignal): Promise<boolean>;
	checkpoint?(job: TrackerBuildJob, cwd: string, signal: AbortSignal): Promise<void>;
	run(argv: readonly string[], cwd: string, signal: AbortSignal): Promise<unknown>;
	publish(
		job: TrackerBuildJob,
		output: unknown,
		cwd: string,
		signal: AbortSignal
	): Promise<TrackerArtifact>;
}
