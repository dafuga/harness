import { access, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import type { GitAdapter } from '../src/adapters/git-source-history/GitAdapter';
import { ModuleTaskRepository } from '../src/repositories/agents-providers/ModuleTaskRepository';
import { ModuleTaskService } from '../src/services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../src/services/agents-providers/ModuleTaskWorkerService';
import { verifiedSubmission } from './support/moduleTaskEvidence';
import { issueAssignment, reserveStart } from '../scripts/module-relay/queue';
import {
	collectCheckpoint,
	fetchAssignment,
	packAssignment,
	receiveCheckpoint
} from '../scripts/module-relay/exchange';
import { checkpointRef } from '../scripts/module-relay/checkpoint';
import { transferAssignment, transferCheckpoint } from '../scripts/module-relay/transfer';
import { runAssignment } from '../scripts/module-relay/worker';
import type { Assignment } from '../scripts/module-relay/protocol.types';
import { attempt, fakeRelay, id, relayFixture, repo } from './support/moduleRelayFixture';

const alternate = '254ea4bb-e23e-487a-9763-b65744444444';
const scratch: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const dispose of scratch.splice(0).reverse()) await dispose();
});

test('MOCK relay returns the native reviewed checkpoint exactly once and transfers only allowlisted metadata', async () => {
	const f = await relayFixture(scratch, true);
	const target = {
		git: f.primary.git,
		assignment: f.assignment,
		remoteRoot: f.git.root,
		remoteScript: '/fixture/relay.ts'
	};
	const relay = fakeRelay(f);
	await transferAssignment(target, relay);
	await transferAssignment(target, relay);
	expect((await new ModuleTaskRepository(f.git.root).read()).commit).toBe(
		f.assignment.queueRevision
	);
	const task = await submitMockTask(f.git, f.assignment);
	await expect(collectCheckpoint(f.git, f.assignment, f.out)).rejects.toThrow('accepted review');
	await expect(access(join(f.out, 'checkpoint.bundle'))).rejects.toThrow();
	const { checkpoint, evidence } = await reviewMockTask(f.git, task);
	expect(await transferCheckpoint(target, relay)).toBe(true);
	expect(await transferCheckpoint(target, relay)).toBe(false);
	expect(await runAssignment(f.git, f.assignment)).toBe(false);
	expect(await f.primary.git.run(['rev-parse', checkpointRef(id)])).toBe(checkpoint);
	const raw = await f.primary.git.run(['show', `refs/harness/module-relay/receipts/${id}`]);
	const receipt = JSON.parse(raw);
	expect(receipt).toEqual({
		assignment: f.assignment,
		attempt: createHash('sha256').update(task.claim!.token).digest('hex'),
		checkpoint,
		review: { verdict: 'accepted', at: expect.any(String), evidence }
	});
	expect(raw).not.toContain(task.claim!.token);
	await writeFile(
		join(f.out, 'receipt.json'),
		JSON.stringify({ ...receipt, attempt: 'a'.repeat(64) })
	);
	await expect(receiveCheckpoint(f.primary.git, f.assignment, f.out)).rejects.toThrow(
		'Conflicting checkpoint receipt'
	);
	await writeFile(join(f.out, 'receipt.json'), raw);
	await new ModuleTaskRepository(f.primary.root).update((queue) => {
		queue.tasks[0].title = 'Primary queue advanced';
	});
	expect(await receiveCheckpoint(f.primary.git, f.assignment, f.out)).toBe(false);
	expect(
		await f.primary.git.attempt([
			'cat-file',
			'-t',
			(await new ModuleTaskRepository(f.git.root).read()).commit!
		])
	).toBeUndefined();
}, 60_000);

test('refuses wrong repository, source tree, contract, dispatch attempt and stale queue before claim', async () => {
	const f = await relayFixture(scratch, false);
	expect(await issueAssignment(f.primary.git, repo, id, attempt)).toEqual(f.assignment);
	await packAssignment(f.primary.git, f.assignment, f.intake);
	await expect(
		fetchAssignment(f.git, { ...f.assignment, repository: 'wrong/harness' }, f.intake)
	).rejects.toThrow('repository mismatch');
	for (const wrong of [
		{ ...f.assignment, sourceTree: 'a'.repeat(40) },
		{ ...f.assignment, contractHash: 'b'.repeat(64) },
		{ ...f.assignment, dispatchAttempt: alternate }
	])
		await expect(fetchAssignment(f.git, wrong, f.intake)).rejects.toThrow(
			'Intake assignment mismatch'
		);
	await expect(issueAssignment(f.primary.git, repo, id, alternate)).rejects.toThrow(
		'already issued'
	);
	const intake = join(f.intake, 'assignment.json');
	const fake = { ...f.assignment, sourceTree: 'a'.repeat(40) };
	await writeFile(intake, JSON.stringify(fake));
	await expect(fetchAssignment(f.git, fake, f.intake)).rejects.toThrow(
		'source or contract identity mismatch'
	);
	await writeFile(intake, JSON.stringify(f.assignment));
	await fetchAssignment(f.git, f.assignment, f.intake);
	const reissued = { ...f.assignment, dispatchAttempt: alternate };
	await writeFile(intake, JSON.stringify(reissued));
	await expect(fetchAssignment(f.git, reissued, f.intake)).rejects.toThrow('already received');
	await new ModuleTaskRepository(f.git.root).update((queue) => {
		queue.tasks[0].title = 'Superseded task';
	});
	await expect(reserveStart(f.git, f.assignment, 'a'.repeat(64))).rejects.toThrow(
		'changed after issue'
	);
	expect(
		await f.git.attempt(['rev-parse', '--verify', `refs/harness/module-relay/started/${id}`])
	).toBeUndefined();
});

test('rejects a task edited between relay reservation and the atomic native claim', async () => {
	const f = await relayFixture(scratch, false);
	await packAssignment(f.primary.git, f.assignment, f.intake);
	await fetchAssignment(f.git, f.assignment, f.intake);
	const repository = new ModuleTaskRepository(f.git.root);
	const run = vi.fn();
	const worker = new ModuleTaskWorkerService(f.git.root, { run }, undefined, {
		preference: {
			claudeOnlyUntil: async () => {
				await repository.update((queue) => {
					queue.tasks[0].title = 'Superseded task';
				});
				return undefined;
			}
		}
	});
	await expect(runAssignment(f.git, f.assignment, worker)).rejects.toThrow('changed before claim');
	expect((await repository.read()).data.tasks[0].claim).toBeUndefined();
	expect(run).not.toHaveBeenCalled();
});

test('rejects extra metadata on a receipt before importing any checkpoint', async () => {
	const f = await relayFixture(scratch, false);
	await writeFile(
		join(f.out, 'receipt.json'),
		JSON.stringify({
			assignment: f.assignment,
			attempt: 'a'.repeat(64),
			checkpoint: 'a'.repeat(40),
			review: {
				verdict: 'accepted',
				at: '2026-01-01T00:00:00Z',
				evidence: {
					commit: 'a'.repeat(40),
					record: 'b'.repeat(64),
					scope: 'full',
					checks: 1
				}
			},
			workerLog: 'fixture-private-output'
		})
	);
	await expect(receiveCheckpoint(f.primary.git, f.assignment, f.out)).rejects.toThrow('workerLog');
	expect(await f.primary.git.attempt(['rev-parse', '--verify', checkpointRef(id)])).toBeUndefined();
});

async function reviewMockTask(git: GitAdapter, task: Awaited<ReturnType<typeof submitMockTask>>) {
	const checkpoint = task.result!.checkpointCommit!;
	const evidence = await verifiedSubmission(
		{ root: git.root, git },
		{
			sourceCommit: task.sourceCommit,
			result: { checkpointCommit: checkpoint }
		}
	);
	await new ModuleTaskService(git.root).review(id, {
		attempt: task.claim!.token,
		verdict: 'accepted',
		reviewer: 'fixture-private-reviewer',
		evidence: evidence.commit
	});
	return {
		checkpoint,
		evidence: { commit: checkpoint, record: evidence.id, scope: 'full', checks: 0 }
	};
}

async function submitMockTask(git: GitAdapter, assignment: Assignment) {
	const run = vi.fn(
		async ({
			cwd,
			model,
			provider,
			intelligence
		}: Parameters<
			NonNullable<ConstructorParameters<typeof ModuleTaskWorkerService>[1]>['run']
		>[0]) => {
			await writeFile(join(cwd, 'src/orders.ts'), 'export const orders = 2;\n');
			return {
				provider,
				model,
				intelligence,
				text: 'fixture-private-output',
				reportedModel: model
			};
		}
	);
	const worker = new ModuleTaskWorkerService(git.root, { run });
	const starts = await Promise.all([
		runAssignment(git, assignment, worker),
		runAssignment(git, assignment, worker)
	]);
	expect(starts.sort()).toEqual([false, true]);
	expect(run).toHaveBeenCalledTimes(1);
	return (await new ModuleTaskService(git.root).show(id)).task;
}
