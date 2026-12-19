import type { E2eContainerArgInput } from './e2eRunner.types';

const BUN_CACHE_VOLUME = 'harness-e2e-bun-cache';

/** Build the hardened `docker run` argument vector for a containerized E2E suite. */
export function buildContainerRunArgs(input: E2eContainerArgInput): string[] {
	const { resources } = input.config;
	const args = [
		'run',
		'--rm',
		'--init',
		'--name',
		input.containerName,
		'--label',
		`harness.e2e.owner=${input.ownerLabel}`,
		'--cap-drop=ALL',
		'--security-opt=no-new-privileges',
		'--read-only',
		'--tmpfs',
		'/tmp:rw,noexec,nosuid,size=512m',
		`--cpus=${resources.cpus}`,
		`--memory=${resources.memoryMiB}m`,
		`--memory-swap=${resources.memoryMiB}m`,
		`--shm-size=${resources.shmMiB}m`,
		'--pids-limit=512'
	];
	if (input.target === 'local') {
		args.push('--network=none');
	}
	args.push(
		'-v',
		`${input.workspaceDir}:/workspace`,
		'-v',
		`${input.artifactsDir}:/artifacts`,
		'-v',
		`${BUN_CACHE_VOLUME}:/cache/bun`,
		'-e',
		`HARNESS_E2E_SUITE=${input.suiteName}`,
		'-e',
		`HARNESS_E2E_PROFILE=${input.profile}`,
		'-e',
		`HARNESS_E2E_SEED=${input.seed}`,
		'-e',
		`HARNESS_E2E_TARGET=${input.target}`,
		'-e',
		`HARNESS_E2E_BUDGET_MODE=${input.budgetMode}`,
		'-e',
		'HEADLESS_RUN_ARTIFACTS=/artifacts'
	);
	if (input.secretEnvFile) {
		args.push('-v', `${input.secretEnvFile}:/run/secrets/e2e.env:ro`);
	}
	args.push(input.config.image);
	return args;
}
