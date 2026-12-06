// @harness-uid u_pk7utwyg6n
import { ModuleRelayError } from './ModuleRelayError';
import { join } from 'node:path';
import type { GitAdapter } from '../../src/adapters/git-source-history/GitAdapter';
import { stableJson } from '../../src/utils/development-tooling/stableJson';
import { packRevision, readJson, saveJson, unbundle } from './bundles';
import {
	acceptCheckpoint,
	checkCheckpoint,
	checkpointReceipt,
	checkpointRef,
	receiptStored
} from './checkpoint';
import { assignmentSchema, checkpointReceiptSchema } from './protocol';
import type { Assignment } from './protocol.types';
import {
	checkCurrentAssignment,
	checkRepository,
	installQueue,
	pinnedTask,
	requireIssued
} from './queue';

export async function packAssignment(git: GitAdapter, assignment: Assignment, directory: string) {
	await requireIssued(git, assignment);
	await checkCurrentAssignment(git, assignment);
	const ref = `refs/harness/module-relay/assignments/${assignment.assignmentId}`;
	await pin(git, ref, assignment.queueRevision);
	await packRevision(git, join(directory, 'assignment.bundle'), ref, assignment.sourceCommit);
	await saveJson(join(directory, 'assignment.json'), assignment);
}

export async function fetchAssignment(git: GitAdapter, assignment: Assignment, directory: string) {
	await checkRepository(git, assignment.repository);
	const sent = assignmentSchema.parse(await readJson(join(directory, 'assignment.json')));
	if (stableJson(sent) !== stableJson(assignment))
		throw new ModuleRelayError('Intake assignment mismatch.');
	const ref = `refs/harness/module-relay/assignments/${assignment.assignmentId}`;
	await unbundle(git, join(directory, 'assignment.bundle'), `${assignment.queueRevision} ${ref}`);
	await pinnedTask(git, assignment);
	await installQueue(git, assignment);
}

export async function collectCheckpoint(
	git: GitAdapter,
	assignment: Assignment,
	directory: string
) {
	const receipt = await checkpointReceipt(git, assignment);
	const ref = checkpointRef(assignment.assignmentId);
	await pin(git, ref, receipt.checkpoint);
	await packRevision(git, join(directory, 'checkpoint.bundle'), ref, assignment.sourceCommit);
	await saveJson(join(directory, 'receipt.json'), receipt);
}

export async function receiveCheckpoint(
	git: GitAdapter,
	assignment: Assignment,
	directory: string
) {
	const receipt = checkpointReceiptSchema.parse(await readJson(join(directory, 'receipt.json')));
	if (stableJson(receipt.assignment) !== stableJson(assignment))
		throw new ModuleRelayError('Returned assignment identity mismatch.');
	await requireIssued(git, assignment);
	if (await receiptStored(git, receipt)) return false;
	const revision = await checkCurrentAssignment(git, assignment);
	const task = await pinnedTask(git, assignment);
	const ref = checkpointRef(assignment.assignmentId);
	await unbundle(git, join(directory, 'checkpoint.bundle'), `${receipt.checkpoint} ${ref}`);
	await checkCheckpoint(git, receipt, task);
	return acceptCheckpoint(git, receipt, revision);
}

async function pin(git: GitAdapter, ref: string, value: string) {
	const result = await git.exec(['update-ref', ref, value, '0'.repeat(40)]);
	if (result.code && (await git.attempt(['rev-parse', '--verify', ref])) !== value)
		throw new ModuleRelayError('Relay ref already points to a different revision.');
}
