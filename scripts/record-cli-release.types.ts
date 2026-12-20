import type { z } from 'zod';
import type { TryRecordResult, tryRecordPlatformRelease } from './record-platform-release';
import type { cliReleaseOptionsSchema } from './record-cli-release';

export type CliReleaseOptions = z.infer<typeof cliReleaseOptionsSchema>;

export interface CliReleaseDeps {
	readonly env?: Record<string, string | undefined>;
	readonly repoRoot?: string;
	readonly nowIso?: string;
	readonly readManifest?: (repoRoot: string) => Promise<{ name?: string; version?: string }>;
	readonly readCommit?: (repoRoot: string) => string | undefined;
	readonly fetcher?: Parameters<typeof tryRecordPlatformRelease>[2];
}

export interface CliReleaseOutcome {
	readonly packageName: string;
	readonly version: string;
	readonly build: string | null;
	readonly dryRun: boolean;
	readonly record: TryRecordResult;
}
