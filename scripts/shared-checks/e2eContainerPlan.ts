import { join } from 'node:path';
import { loadE2eConfigFile, type E2eProfileName } from '../../packages/e2e-gate/src';
import type { SharedCheck } from './sharedCheck.types';

/** Build a cache-keyed SharedCheck for a containerized suite in harness.e2e.json. */
export async function planContainerE2eCheck(
	repoDir: string,
	suiteName: string,
	profileOverride?: E2eProfileName,
	seedOverride?: number
): Promise<SharedCheck | null> {
	const config = await loadE2eConfigFile(join(repoDir, 'harness.e2e.json'));
	const suite = config.suites[suiteName];
	if (!suite || suite.runtime !== 'container') return null;
	const profile = profileOverride ?? suite.profile ?? config.gate.defaultProfile;
	const seed = seedOverride ?? config.gate.defaultSeed;
	return {
		id: `e2e:container:${suiteName}`,
		cwd: '.',
		timeoutMs: suite.timeoutMs ?? config.resources.timeoutMs,
		browser: true,
		command: [
			'bun',
			'src/cli/index.ts',
			'e2e',
			'run',
			'--suite',
			suiteName,
			'--profile',
			profile,
			'--seed',
			String(seed)
		],
		e2eContainer: {
			image: config.image,
			suite: suiteName,
			profile,
			seed
		}
	};
}

/** Return true when a SharedCheck targets a containerized E2E suite eligible for Linux/NUC execution. */
export function isContainerizedLinuxCheck(check: SharedCheck): boolean {
	if (!check.e2eContainer) return false;
	return (
		check.cwd === '.' &&
		check.id === `e2e:container:${check.e2eContainer.suite}` &&
		check.command[0] === 'bun' &&
		check.command[2] === 'e2e' &&
		check.command[3] === 'run'
	);
}
