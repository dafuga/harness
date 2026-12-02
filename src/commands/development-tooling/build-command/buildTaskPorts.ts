// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { ModuleTaskService } from '../../../services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../../../services/agents-providers/ModuleTaskWorkerService';
import { loadUnits } from '../../../workflows/development-tooling/load-units/loadUnits';
import { mockTaskRunner } from './mockTaskRunner';
import { trackerBuildCall } from './buildTracker';
import type { BuildTargetInput, BuiltPartInput, TaskBuildPorts } from './buildTask.types';

/** Live effects: committed target units, the task queue and one foreground worker turn per call. */
export function taskBuildPorts(root: string, tracker: string): TaskBuildPorts {
	const service = new ModuleTaskService(root);
	return {
		registerTargets: (targets) => registerTargets(root, targets),
		land: (parts) => land(root, parts),
		note: async (text) => void (await trackerBuildCall(['note', tracker, text])),
		feature: async (input) => void (await service.feature(input)),
		add: async (input) => void (await service.add(input)),
		retry: async (task) => void (await service.retry(task)),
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

function problems(outcome: { problems?: unknown }) {
	return outcome.problems ? JSON.stringify(outcome.problems).slice(0, 400) : undefined;
}

/** Create missing targets and commit their registry manifests in one index pass and one commit. */
async function registerTargets(root: string, targets: BuildTargetInput[]) {
	const git = new GitAdapter(root);
	for (const { target, title } of targets) {
		const file = join(root, target);
		if (existsSync(file)) continue;
		await mkdir(dirname(file), { recursive: true });
		await writeFile(file, `<h1>${title}</h1>\n`);
	}
	const loaded = await loadUnits(root);
	const units = targets.map(({ target }) => {
		const unit = loaded.fresh.manifests.find((row) => row.owns.source.includes(target));
		if (!unit) throw new ExpectedCliError(`No unit owns ${target} after indexing.`);
		return unit;
	});
	const written = await loaded.repository.write(units);
	const subject =
		targets.length === 1
			? `chore: register the ${targets[0].title} build target`
			: `chore: register ${targets.length} build targets`;
	const paths = [...targets.map((row) => row.target), ...written];
	const commit = await commitPaths(git, subject, paths);
	return units.map((unit) => ({ module: unit.id, commit }));
}

/** Bring each passed checkpoint's own files onto the build branch in one commit. */
async function land(root: string, parts: BuiltPartInput[]) {
	const git = new GitAdapter(root);
	const paths: string[] = [];
	for (const part of parts)
		for (const file of part.files) {
			if ((await git.attempt(['cat-file', '-e', `${part.checkpoint}:${file}`])) === undefined)
				continue;
			await git.run(['restore', '--source', part.checkpoint, '--staged', '--worktree', '--', file]);
			paths.push(file);
		}
	const subject =
		parts.length === 1
			? `feat: land the built ${parts[0].component}`
			: `feat: land ${parts.length} built parts`;
	return commitPaths(git, subject, paths);
}

async function commitPaths(git: GitAdapter, subject: string, paths: string[]) {
	if (paths.length) {
		await git.run(['add', '--', ...paths]);
		const staged = await git.attempt(['diff', '--cached', '--quiet', '--', ...paths]);
		if (staged === undefined) await git.run(['commit', '-m', subject, '--', ...paths]);
	}
	return (await git.run(['rev-parse', 'HEAD'])).trim();
}
