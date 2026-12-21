import { z } from 'zod';
import type {
	TestRunRow,
	TestStatusData
} from '../../../components/projects-sessions/hub-home/testRun.types';
import type { PreviewPartTestSummary } from '../../../components/projects-sessions/hub-home/previewHeader.types';

export type { TestRunRow, TestStatusData };
export type { PreviewPartTestSummary };

export const testRunRecordSchema = z.object({
	id: z.union([z.string(), z.number()]).nullable(),
	at: z.string().nullable(),
	duration: z.string().nullable(),
	passed: z.number().int().nonnegative(),
	total: z.number().int().nonnegative(),
	matchPercent: z.number().min(0).max(100).nullable()
});

export interface TestStatusInput {
	readonly visual: boolean;
	readonly currentSha: string;
	readonly currentMessage?: string | null;
	readonly run?: {
		readonly id?: string | number | null;
		readonly at?: string | null;
		readonly duration?: string | null;
		readonly passed: number;
		readonly total: number;
		readonly failingNames?: readonly string[];
		readonly matchPercent?: number | null;
	} | null;
	/** A run is in progress on the current version. */
	readonly running?: boolean;
	readonly runningRunId?: string | number | null;
	readonly runningAt?: string | null;
	/** Screenshot match of the last recorded run, shown when the current version has no run. */
	readonly matchPercent?: number | null;
	readonly lastTestedSha?: string | null;
	readonly behindCount?: number | null;
	readonly previousPassingSha?: string | null;
	readonly designMatchLabel?: string | null;
}

export interface TestRunRowOptions {
	readonly visual: boolean;
	/** Screenshot match percent by commit SHA, for visual parts. */
	readonly matchBySha?: Readonly<Record<string, number | null>>;
	/** Recorded run id by commit SHA. */
	readonly runIdBySha?: Readonly<Record<string, string | number | null>>;
	/** Run in progress on the current SHA, when one is recorded. */
	readonly runningSha?: string | null;
}
