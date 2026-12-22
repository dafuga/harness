// @harness-uid u_u5at6ac7ul
import type { z } from 'zod';
import type {
	resourceConfigSchema,
	resourceJobSchema,
	resourceRequestSchema
} from './resourceTypes';

export type ResourceConfig = z.infer<typeof resourceConfigSchema>;

export type ResourceRequest = z.infer<typeof resourceRequestSchema>;

export interface ResourceSnapshot {
	status: 'available' | 'unavailable';
	sampledAt: number;
	logicalCores: number;
	usableCores: number;
	cpuUsedPercent: number | null;
	cpuAvailableCores: number;
	memoryTotalBytes: number;
	memoryAvailableBytes: number;
	memoryPressure: 'normal' | 'warning' | 'critical' | 'unknown';
	/** Why no new heavy job may start on this computer now. */
	heavyBrake?: string;
	reason?: string;
	/** An unavailable probe may report a read failure that another sample cannot fix. */
	retryable?: boolean;
}

export type ResourceJob = z.infer<typeof resourceJobSchema>;

export interface ResourceContext {
	id: string;
	env: Record<string, string | undefined>;
	track(pid: number): void;
	/** Nested work running under its parent's lease, which owns accounting and teardown. */
	inherited?: boolean;
}
