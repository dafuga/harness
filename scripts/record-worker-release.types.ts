import type { z } from 'zod';
import type { TryRecordResult, tryRecordPlatformRelease } from './record-platform-release';
import type { workerReleaseOptionsSchema } from './record-worker-release';

export type WorkerTarget = 'relay' | 'tracker-hub';

export type WorkerReleaseOptions = z.infer<typeof workerReleaseOptionsSchema>;

export interface WorkerCommandResult {
	readonly status: number | null;
	readonly stdout: string;
	readonly stderr: string;
}

export interface WorkerReleaseDeps {
	readonly env?: Record<string, string | undefined>;
	readonly repoRoot?: string;
	readonly nowIso?: string;
	readonly run?: (
		args: readonly string[],
		cwd: string,
		env: Record<string, string | undefined>
	) => WorkerCommandResult;
	readonly fetcher?: Parameters<typeof tryRecordPlatformRelease>[2];
}

export interface WorkerReleaseOutcome {
	readonly worker: WorkerTarget;
	readonly env?: string;
	readonly cwd: string;
	readonly command: readonly string[];
	readonly versionId: string | null;
	readonly dryRun: boolean;
	readonly record: TryRecordResult;
}
