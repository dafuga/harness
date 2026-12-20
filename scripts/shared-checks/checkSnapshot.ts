import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { formatCheckFailure } from './checkBatching';
import type { CheckFailure, CheckSnapshot } from './checkExecution.types';
import { checkGit } from './checkGit';
import { runCheck } from './checkInvocation';
import { installCheckChromium, installCheckDependencies } from './checkPlanning';
import type { CheckObservation, CheckPlan } from './sharedCheck.types';

export function hasPendingBrowserWork(
	plan: CheckPlan,
	satisfied: ReadonlyMap<string, CheckObservation>
): boolean {
	return (
		plan.checks.some((check) => check.browser && !satisfied.has(check.id)) ||
		Boolean(plan.setup?.some((check) => check.browser))
	);
}

/** Install what a fresh checkout needs. Every checkout, including each release shard, runs this. */
export async function prepareSnapshot(
	plan: CheckPlan,
	satisfied: ReadonlyMap<string, CheckObservation>,
	snapshot: CheckSnapshot
): Promise<{ snapshot: CheckSnapshot; failed?: CheckFailure }> {
	// GitHub Actions provisions the locked browser on its isolated runner before starting checks.
	const provisionChromium =
		snapshot.env.GITHUB_ACTIONS !== 'true' &&
		hasPendingBrowserWork(
			{ ...plan, checks: plan.checks.filter((check) => !check.e2eContainer) },
			satisfied
		);
	const ready = provisionChromium
		? {
				...snapshot,
				env: {
					...snapshot.env,
					PLAYWRIGHT_BROWSERS_PATH: join(snapshot.queue.home, 'playwright-browsers')
				}
			}
		: snapshot;
	const setup = [
		...(existsSync(join(snapshot.directory, 'bun.lock')) ? [installCheckDependencies] : []),
		...(provisionChromium ? [installCheckChromium] : []),
		...(plan.setup ?? [])
	];
	for (const check of setup) {
		const result = await runCheck(ready, check);
		snapshot.signal.throwIfAborted();
		if (result.status !== 'passed')
			return { snapshot: ready, failed: formatCheckFailure(check, result) };
		checkGit(snapshot.directory, ['diff', '--quiet', 'HEAD', '--']);
	}
	return { snapshot: ready };
}
