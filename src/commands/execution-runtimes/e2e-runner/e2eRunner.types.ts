import type {
	E2eBudgetMode,
	E2eConfig,
	E2eProfileName,
	E2eTargetName
} from '../../../../packages/e2e-gate/src';

export interface E2eDockerEndpoint {
	socket: string;
	configDir: string;
	engine: 'colima' | 'docker' | 'podman';
}

export interface E2eRunOptions {
	focus?: string;
	workspace?: { name: string; args: string[] };
	suite: string;
	configPath?: string;
	profile?: E2eProfileName;
	seed?: number;
	budgetMode?: E2eBudgetMode;
	target?: E2eTargetName;
	artifactsDir?: string;
	taskId?: string;
	cwd?: string;
	dryRun?: boolean;
}

export interface E2eContainerArgInput {
	/** Where page measurements go. Absent when the checkout does not match a commit. */
	pageMetrics?: PageMetricsTarget;
	focusedFile?: string;
	config: E2eConfig;
	containerName: string;
	ownerLabel: string;
	workspaceDir: string;
	artifactsDir: string;
	suiteName: string;
	profile: E2eProfileName;
	seed: number;
	target: E2eTargetName;
	budgetMode: E2eBudgetMode;
	secretEnvFile?: string;
}

export interface E2eDockerExecutor {
	inspectImage(image: string): Promise<boolean>;
	pullImage(image: string): Promise<void>;
	runContainer(args: readonly string[], timeoutMs: number): Promise<number>;
	removeContainer(name: string): Promise<void>;
	listOwnedContainers(ownerLabel?: string): Promise<string[]>;
}

export type FfprobeRunner = (filePath: string) => Promise<string>;

export interface E2eVideoValidationResult {
	ok: boolean;
	path: string;
	sizeBytes?: number;
	reason?: string;
}

export interface E2eRunResult {
	exitCode: number;
	containerName: string;
	artifactsDir: string;
	image: string;
	runtimeUsed: 'container';
	dockerArgs: string[];
	videos: E2eVideoValidationResult[];
}

export interface PageMetricsTarget {
	root: string;
	runId: string;
	commit: string;
	app: string;
}
