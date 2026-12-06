// @harness-uid u_wu2pn6db2f
import { ModuleRelayError } from './ModuleRelayError';
import { GitAdapter } from '../../src/adapters/git-source-history/GitAdapter';
import { acceptanceEvidence } from '../../src/services/agents-providers/module-task-service/acceptanceEvidence';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import { stableJson } from '../../src/utils/development-tooling/stableJson';
import { attemptDigest, checkpointReceiptSchema } from './protocol';
import type { Assignment, CheckpointReceipt } from './protocol.types';
import { liveQueue, pinnedTask, queueRef, queueTask, startedAssignment } from './queue';

export async function checkpointReceipt(git: GitAdapter, assignment: Assignment) {
	const pinned = await pinnedTask(git, assignment);
	const current = await liveQueue(git, assignment);
	const { task } = await queueTask(git, current, pinned.id);
	const dispatch = await startedAssignment(git, assignment);
	if (!dispatch) throw new ModuleRelayError('Checkpoint has no matching relay start.');
	const { result, claim } = task;
	const review = task.reviews.find((entry) => entry.attempt === claim?.token);
	if (
		task.status !== 'accepted' ||
		claim?.worker !== pinned.id ||
		!result?.attempt ||
		result.attempt !== claim.token ||
		attemptDigest(result.attempt) !== dispatch.attempt ||
		result.sourceCommit !== assignment.sourceCommit ||
		task.contractHash !== assignment.contractHash ||
		task.sourceCommit !== assignment.sourceCommit ||
		!review?.evidence ||
		review.verdict !== 'accepted' ||
		!review.reviewer ||
		review.reviewer === 'unattributed'
	)
		throw new ModuleRelayError(
			'Only an attributed, accepted review of the assigned attempt can be returned.'
		);
	const receipt = checkpointReceiptSchema.parse({
		assignment,
		attempt: dispatch.attempt,
		checkpoint: result.checkpointCommit,
		review: { verdict: review.verdict, at: review.at, evidence: review.evidence }
	});
	await checkCheckpoint(git, receipt, pinned);
	const evidence = await acceptanceEvidence(git.root, task, receipt.review.evidence.commit);
	if (stableJson(evidence) !== stableJson(receipt.review.evidence))
		throw new ModuleRelayError('Review evidence mismatch.');
	return receipt;
}

export async function checkCheckpoint(
	git: GitAdapter,
	receipt: CheckpointReceipt,
	task: ModuleTask
) {
	const { checkpoint, assignment } = receipt;
	if (
		(await git.run(['rev-list', '--parents', '-n', '1', checkpoint])) !==
		`${checkpoint} ${assignment.sourceCommit}`
	)
		throw new ModuleRelayError('Checkpoint is not a direct child of the assigned source.');
	const changed = await git.bytes([
		'diff',
		'--name-only',
		'--no-renames',
		'-z',
		assignment.sourceCommit,
		checkpoint
	]);
	const paths = changed.toString('utf8').split('\0').filter(Boolean);
	if (!paths.length || paths.some((path) => !task.module.files.includes(path)))
		throw new ModuleRelayError('Checkpoint changes are outside the assigned paths.');
}

export function checkpointRef(id: string) {
	return `refs/harness/module-relay/checkpoints/${id}`;
}

function receiptRef(id: string) {
	return `refs/harness/module-relay/receipts/${id}`;
}

export async function receiptStored(git: GitAdapter, receipt: CheckpointReceipt) {
	const id = receipt.assignment.assignmentId;
	return (
		(await git.attempt(['show', receiptRef(id)])) === stableJson(receipt).trim() &&
		(await git.attempt(['rev-parse', '--verify', checkpointRef(id)])) === receipt.checkpoint
	);
}

export async function acceptCheckpoint(
	git: GitAdapter,
	receipt: CheckpointReceipt,
	revision: string
) {
	const id = receipt.assignment.assignmentId;
	const oid = await git.run(['hash-object', '-w', '--stdin'], { input: stableJson(receipt) });
	const result = await git.exec(['update-ref', '--stdin'], {
		input: `verify ${queueRef} ${revision}\ncreate ${receiptRef(id)} ${oid}\ncreate ${checkpointRef(id)} ${receipt.checkpoint}\n`
	});
	if (result.code === 0) return true;
	if (await receiptStored(git, receipt)) return false;
	throw new ModuleRelayError('Conflicting checkpoint receipt for this assignment.');
}
