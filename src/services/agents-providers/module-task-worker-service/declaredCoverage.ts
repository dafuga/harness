// @harness-uid u_b4uzqkb2i6
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ModuleTaskWorktreeAdapter } from '../../../adapters/agents-providers/ModuleTaskWorktreeAdapter';
import type { ModuleTask } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import { loadCompletionConfig } from '../completion-hooks/completionConfig';
import type { DeclaredCoverage } from '../completion-hooks/moduleCompletionMeasurement.types';
import { taskWrites } from './taskClaim';

export async function declaredCoverage(
	root: string,
	task: ModuleTask,
	revision: string
): Promise<DeclaredCoverage | undefined> {
	if (!task.check || !task.verificationFiles?.length) return undefined;
	const config = await loadCompletionConfig(new GitAdapter(root), revision);
	const argv = config.moduleVerification?.flatMap((arg) =>
		arg === '{tests}' ? task.verificationFiles!.map((path) => './' + path) : [arg]
	);
	if (!isDeepStrictEqual(argv, task.check.argv)) return undefined;
	const directory = await mkdtemp(join(tmpdir(), 'harness-declared-coverage-'));
	return {
		directory,
		report: join(directory, 'lcov.info'),
		owner: root,
		timeoutMs: task.check.timeoutMs
	};
}

export async function checkedTree(
	coverage: DeclaredCoverage,
	git: GitAdapter,
	task: ModuleTask
): Promise<string> {
	const paths = await taskWrites(git, task);
	const revision = await new ModuleTaskWorktreeAdapter(coverage.owner).checkpoint({
		cwd: git.root,
		source: task.sourceCommit,
		paths
	});
	return git.run(['rev-parse', revision + '^{tree}']);
}

export async function releaseDeclaredCoverage(coverage: DeclaredCoverage): Promise<void> {
	await rm(coverage.directory, { recursive: true, force: true });
}
