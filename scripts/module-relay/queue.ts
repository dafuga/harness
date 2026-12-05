// @harness-uid u_rg5gkftrpk
import { ModuleRelayError } from './ModuleRelayError';
import { GitAdapter } from '../../src/adapters/git-source-history/GitAdapter';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { queueSchema } from '../../src/repositories/agents-providers/module-task-repository/taskSchemas';
import { claimable } from '../../src/services/agents-providers/module-task-worker-service/taskClaim';
import { stableJson } from '../../src/utils/development-tooling/stableJson';
import {
	assignmentSchema,
	contractDigest,
	repositoryId,
	reservationSchema,
	taskId
} from './protocol';
import type { Assignment } from './protocol.types';

export const queueRef = 'refs/harness/tasks';

export async function queueTask(git: GitAdapter, revision: string, id: string) {
	const raw = JSON.parse(await git.run(['show', `${revision}:queue.json`]));
	const { tasks } = queueSchema.parse(raw);
	const candidates = tasks.filter((task) => task.id === id);
	if (candidates.length !== 1)
		throw new ModuleRelayError('Assignment must identify exactly one task.');
	const [task] = candidates;
	task.wantedContract = raw.tasks[tasks.indexOf(task)].wantedContract;
	if (contractDigest(task.wantedContract) !== task.contractHash)
		throw new ModuleRelayError('Wanted contract hash mismatch.');
	return { task, tasks };
}

export async function checkRepository(git: GitAdapter, repository: string) {
	repositoryId.parse(repository);
	const url = await git.run(['config', '--local', '--get', 'remote.origin.url']);
	const identity = url.match(
		/^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([^?#]+)$/
	)?.[1];
	if (identity?.replace(/\.git$/, '').toLowerCase() !== repository.toLowerCase())
		throw new ModuleRelayError('Relay repository mismatch.');
}

function checkQueued(task: ModuleTask, tasks: ModuleTask[]) {
	if (
		task.assignee !== task.id ||
		task.claim ||
		task.result ||
		task.repairCommit ||
		task.claimHistory.length ||
		task.attempts.length ||
		task.reviews.length ||
		!claimable(task, task.id, [task.module.id]) ||
		tasks.filter((candidate) => claimable(candidate, task.id, [task.module.id])).length !== 1
	)
		throw new ModuleRelayError('Assignment is stale or has no exclusive worker selection.');
}

export async function issueAssignment(
	git: GitAdapter,
	repository: string,
	id: string,
	attempt: string
) {
	await checkRepository(git, repository);
	const issuedRef = `refs/harness/module-relay/issued/${taskId.parse(id)}`;
	const prior = await git.attempt(['show', issuedRef]);
	if (prior) {
		const assignment = assignmentSchema.parse(JSON.parse(prior));
		if (assignment.dispatchAttempt !== attempt || assignment.repository !== repository)
			throw new ModuleRelayError('Assignment already issued.');
		await checkCurrentAssignment(git, assignment);
		return assignment;
	}
	const queueRevision = await git.run(['rev-parse', '--verify', queueRef]);
	const { task, tasks } = await queueTask(git, queueRevision, id);
	checkQueued(task, tasks);
	const assignment = assignmentSchema.parse({
		version: 1,
		repository,
		sourceCommit: task.sourceCommit,
		sourceTree: await git.run(['rev-parse', `${task.sourceCommit}^{tree}`]),
		queueRevision,
		contractHash: task.contractHash,
		assignmentId: task.id,
		dispatchAttempt: attempt
	});
	const ref = dispatchRef('issued', assignment);
	const pin = await assignmentPin(git, assignment);
	const result = await git.exec(['update-ref', '--stdin'], {
		input: `verify ${queueRef} ${queueRevision}\ncreate ${ref} ${pin}\n`
	});
	if (result.code !== 0 && (await git.attempt(['rev-parse', '--verify', ref])) !== pin)
		throw new ModuleRelayError('Assignment already issued or queue changed during issue.');
	return assignment;
}

export async function pinnedTask(git: GitAdapter, assignment: Assignment) {
	await checkRepository(git, assignment.repository);
	const { task, tasks } = await queueTask(git, assignment.queueRevision, assignment.assignmentId);
	checkQueued(task, tasks);
	if (
		task.sourceCommit !== assignment.sourceCommit ||
		task.contractHash !== assignment.contractHash ||
		(await git.run(['rev-parse', `${task.sourceCommit}^{tree}`])) !== assignment.sourceTree
	)
		throw new ModuleRelayError('Assignment source or contract identity mismatch.');
	return task;
}

export async function liveQueue(git: GitAdapter, assignment: Assignment) {
	const current = await git.run(['rev-parse', '--verify', queueRef]);
	await requireAncestry(git, assignment.queueRevision, current);
	return current;
}

export async function checkCurrentAssignment(git: GitAdapter, assignment: Assignment) {
	const expected = await pinnedTask(git, assignment);
	const revision = await liveQueue(git, assignment);
	const { task, tasks } = await queueTask(git, revision, expected.id);
	checkQueued(task, tasks);
	if (stableJson(task) !== stableJson(expected))
		throw new ModuleRelayError('Assignment changed after issue.');
	return revision;
}

export async function startedAssignment(git: GitAdapter, assignment: Assignment) {
	const raw = await git.attempt(['show', dispatchRef('started', assignment)]);
	if (!raw) return undefined;
	const reservation = reservationSchema.parse(JSON.parse(raw));
	if (stableJson(reservation.assignment) !== stableJson(assignment))
		throw new ModuleRelayError('Assignment already has a different dispatch attempt.');
	return reservation;
}

export async function reserveStart(git: GitAdapter, assignment: Assignment, attempt: string) {
	if (stableJson(await receivedAssignment(git, assignment.assignmentId)) !== stableJson(assignment))
		throw new ModuleRelayError('Assignment does not match the received dispatch.');
	if (await startedAssignment(git, assignment)) return false;
	const fence = dispatchRef('started', assignment);
	const reservation = reservationSchema.parse({ assignment, attempt });
	const pin = await git.run(['hash-object', '-w', '--stdin'], { input: stableJson(reservation) });
	let current: string;
	try {
		current = await checkCurrentAssignment(git, assignment);
	} catch (error) {
		if (await startedAssignment(git, assignment)) return false;
		throw error;
	}
	const write = await git.exec(['update-ref', '--stdin'], {
		input: `verify ${queueRef} ${current}\ncreate ${fence} ${pin}\n`
	});
	if (write.code === 0) return true;
	if (await startedAssignment(git, assignment)) return false;
	throw new ModuleRelayError('Queue changed before reservation. Retry the relay.');
}

export async function installQueue(git: GitAdapter, assignment: Assignment) {
	const ref = dispatchRef('received', assignment);
	const pin = await assignmentPin(git, assignment);
	for (let retry = 0; retry < 8; retry++) {
		const received = await git.attempt(['rev-parse', '--verify', ref]);
		if (received === pin) return;
		if (received)
			throw new ModuleRelayError('A different dispatch was already received for this assignment.');
		const current = await git.attempt(['rev-parse', '--verify', queueRef]);
		const queueEdit = current
			? `verify ${queueRef} ${await checkCurrentAssignment(git, assignment)}`
			: `create ${queueRef} ${assignment.queueRevision}`;
		const write = await git.exec(['update-ref', '--stdin'], {
			input: `${queueEdit}\ncreate ${ref} ${pin}\n`
		});
		if (write.code === 0) return;
	}
	throw new ModuleRelayError('Queue changed during intake. Retry the relay.');
}

export async function receivedAssignment(git: GitAdapter, id: string) {
	const ref = `refs/harness/module-relay/received/${taskId.parse(id)}`;
	const raw = await git.attempt(['show', ref]);
	if (!raw) throw new ModuleRelayError('No received dispatch for this assignment.');
	const assignment = assignmentSchema.parse(JSON.parse(raw));
	if (assignment.assignmentId !== id) throw new ModuleRelayError('Received assignment mismatch.');
	return assignment;
}

export async function requireAncestry(git: GitAdapter, ancestor: string, descendant: string) {
	if ((await git.exec(['merge-base', '--is-ancestor', ancestor, descendant])).code !== 0)
		throw new ModuleRelayError('Relay revision is outside the assigned history.');
}

export async function requireIssued(git: GitAdapter, assignment: Assignment) {
	await checkRepository(git, assignment.repository);
	const seen = await git.attempt(['show', dispatchRef('issued', assignment)]);
	if (seen !== stableJson(assignment).trim())
		throw new ModuleRelayError('Assignment does not match the issued dispatch.');
}

function dispatchRef(stage: 'issued' | 'received' | 'started', assignment: Assignment) {
	return `refs/harness/module-relay/${stage}/${assignment.assignmentId}`;
}

function assignmentPin(git: GitAdapter, assignment: Assignment) {
	return git.run(['hash-object', '-w', '--stdin'], { input: stableJson(assignment) });
}
