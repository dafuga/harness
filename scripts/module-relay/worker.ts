// @harness-uid u_amb7f445i6
import { ModuleRelayError } from './ModuleRelayError';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { GitAdapter } from '../../src/adapters/git-source-history/GitAdapter';
import { ModuleTaskRepository } from '../../src/repositories/agents-providers/ModuleTaskRepository';
import { ModuleTaskWorkerService } from '../../src/services/agents-providers/ModuleTaskWorkerService';
import { stableJson } from '../../src/utils/development-tooling/stableJson';
import type { Assignment } from './protocol.types';
import { attemptDigest } from './protocol';
import { pinnedTask, requireAncestry, reserveStart } from './queue';

export function requireNucAccount() {
	const lookup = spawnSync('/usr/bin/id', ['-u', 'harness'], {
		encoding: 'utf8',
		env: {},
		timeout: 5_000
	});
	if (
		process.platform !== 'linux' ||
		lookup.status !== 0 ||
		lookup.stdout?.trim() !== String(process.geteuid?.())
	)
		throw new ModuleRelayError('Run the NUC relay as the dedicated Linux harness account.');
	return { username: 'harness', homedir: '/home/harness' };
}

export function nucWorkerEnvironment() {
	const { homedir, username } = requireNucAccount();
	return {
		HOME: homedir,
		USER: username,
		LOGNAME: username,
		PATH: `${homedir}/.local/bin:${homedir}/.bun/bin:/usr/local/bin:/usr/bin:/bin`
	};
}

export async function startAssignment(git: GitAdapter, id: string, cli: string) {
	const worker = spawn(
		process.execPath,
		['--env-file=/dev/null', cli, 'run-reserved', git.root, id],
		{
			cwd: git.root,
			stdio: 'ignore',
			env: nucWorkerEnvironment()
		}
	);
	const status = await new Promise<number | null>((resolve, reject) => {
		worker.once('error', reject);
		worker.once('close', resolve);
	});
	if (status === 10) return 'already reserved';
	if (status !== 0)
		throw new ModuleRelayError('NUC worker stopped. Inspect the local task queue for its outcome.');
	return 'worker exited';
}

export async function runAssignment(
	git: GitAdapter,
	assignment: Assignment,
	worker: ModuleTaskWorkerService = new ModuleTaskWorkerService(git.root, undefined, undefined, {
		allowTaskChecks: true
	})
) {
	const expected = await pinnedTask(git, assignment);
	const token = randomUUID();
	if (!(await reserveStart(git, assignment, attemptDigest(token)))) return false;
	const result = await ModuleTaskRepository.withUpdateGuard(
		async (root, before, after) => {
			if (root !== git.root) return;
			const existing = new Set(before.data.tasks.map((task) => task.claim?.token));
			const claims = after.tasks.filter((task) => task.claim && !existing.has(task.claim.token));
			if (!claims.length) return;
			const [claimed] = claims;
			const previous = before.data.tasks.find((task) => task.id === claimed.id);
			if (
				claims.length !== 1 ||
				claimed.id !== expected.id ||
				claimed.claim?.worker !== expected.id ||
				stableJson(previous) !== stableJson(expected) ||
				!before.commit
			)
				throw new ModuleRelayError('Assignment changed before claim.');
			await requireAncestry(git, assignment.queueRevision, before.commit);
			claimed.claim.token = token;
		},
		() => worker.once(expected.id, [expected.module.id])
	);
	if (result.status !== 'review')
		throw new ModuleRelayError('Reserved assignment did not reach review.');
	return true;
}
