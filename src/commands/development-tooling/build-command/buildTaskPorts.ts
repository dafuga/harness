// @harness-uid u_kw7hf3onif
import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { ModuleTaskService } from '../../../services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../../../services/agents-providers/ModuleTaskWorkerService';
import { loadUnits } from '../../../workflows/development-tooling/load-units/loadUnits';
import { mockTaskRunner } from './mockTaskRunner';
import type { TaskBuildPorts } from './buildTask.types';

/** Live effects: a committed route unit, the task queue and one foreground worker turn. */
export function taskBuildPorts(root: string, tracker: string): TaskBuildPorts {
	const service = new ModuleTaskService(root);
	return {
		registerTarget: (target, title) => registerTarget(root, target, title),
		feature: async (input) => void (await service.feature(input)),
		add: async (input) => void (await service.add(input)),
		retry: async (task) => void (await service.retry(task)),
		land: (commit) => landCheckpoint(root, commit),
		work: async (worker, module, files) => {
			const runner = mockTaskRunner(files);
			const workers = runner
				? new ModuleTaskWorkerService(root, runner, tracker, { allowTaskChecks: true })
				: new ModuleTaskWorkerService(root, undefined, tracker, { allowTaskChecks: true });
			const outcome = await workers.once(worker, [module], AbortSignal.timeout(3_600_000));
			if (!('task' in outcome))
				return { status: outcome.status, costUsd: 0, checkPassed: false, error: problems(outcome) };
			const result = outcome.result;
			const executions = result.executions ?? [];
			return {
				status: outcome.status,
				error: result.error,
				checkpoint: result.checkpointCommit,
				model: result.reportedModel ?? result.model,
				costUsd: executions.reduce((sum, row) => sum + (row.apiCost?.usd ?? 0), 0),
				checkPassed: result.checkRounds?.at(-1)?.status === 'passed'
			};
		},
		now: () => performance.now()
	};
}

/** Fast-forward to a worker checkpoint, or replay it when the branch moved on. */
async function landCheckpoint(root: string, commit: string) {
	const git = new GitAdapter(root);
	if ((await git.attempt(['merge-base', '--is-ancestor', commit, 'HEAD'])) !== undefined) return;
	if ((await git.attempt(['merge', '--ff-only', commit])) !== undefined) return;
	await git.run(['cherry-pick', commit]);
}

function problems(outcome: { problems?: unknown }) {
	return outcome.problems ? JSON.stringify(outcome.problems).slice(0, 400) : undefined;
}

/** Create the route if needed and commit its registry manifest so the task queue accepts it. */
async function registerTarget(root: string, target: string, title: string) {
	const git = new GitAdapter(root);
	const file = join(root, target);
	const exists = await access(file).then(
		() => true,
		() => false
	);
	if (!exists) {
		await mkdir(dirname(file), { recursive: true });
		await writeFile(file, `<h1>${title}</h1>\n`);
	}
	const loaded = await loadUnits(root);
	const unit = loaded.fresh.manifests.find((row) => row.owns.source.includes(target));
	if (!unit) throw new ExpectedCliError(`No unit owns ${target} after indexing.`);
	const written = await loaded.repository.write([unit]);
	const paths = [target, ...written];
	await git.run(['add', '--', ...paths]);
	const staged = await git.attempt(['diff', '--cached', '--quiet', '--', ...paths]);
	if (staged === undefined)
		await git.run(['commit', '-m', `chore: register the ${title} build target`, '--', ...paths]);
	return { module: unit.id, commit: (await git.run(['rev-parse', 'HEAD'])).trim() };
}
