// @harness-uid u_b4uzqkb2i6
import { declaredCoverage, releaseDeclaredCoverage } from './declaredCoverage';
import { taskCheckLoop } from './taskCheckLoop';
import { snapshotTaskWork } from './taskWorkspace';
import type { CheckedModuleInput } from './taskDispatch.types';

export async function checkModuleTask(check: CheckedModuleInput): Promise<void> {
	const { root, task, input, result, options, runner, turn } = check;
	const coverage = options.reuseDeclaredCoverage
		? await declaredCoverage(root, task, result.sourceCommit ?? task.sourceCommit)
		: undefined;
	const completion = {
		runner,
		signal: input.signal,
		workspacePool: options.completionWorkspaces,
		declaredCoverage: coverage
	};
	try {
		const error = await taskCheckLoop(task, input, result, {
			coverage,
			turn,
			freshHaikuCheckRepair: options.freshHaikuCheckRepair,
			freshSonnetCheckRepair: options.freshSonnetCheckRepair,
			contractCheckFailure: options.contractCheckFailure
		});
		if (error) {
			result.error = error;
			result.failureCause = 'check';
		}
		await snapshotTaskWork(root, task, result, error ? undefined : completion);
	} finally {
		if (coverage) await releaseDeclaredCoverage(coverage);
	}
}
