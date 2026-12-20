import { expect, test } from 'vitest';
import { extractCompareComments } from '../../src/lib/projects-sessions/hub-home/CompareFactory.adapter.receipts';

const NOW = '2026-12-20T16:00:00.000Z';

const makeReceipt = (overrides: Record<string, unknown> = {}) => ({
	receiptId: 'rcpt-1',
	taskId: 'task-123',
	idempotencyKey: 'idem-key-001',
	projectId: 'proj-1',
	commentId: 'c1',
	revision: 'rev-1',
	state: 'working',
	replayed: false,
	recordedAt: NOW,
	compareVersion: 'e:production',
	...overrides
});

const makeEvidence = (overrides: Record<string, unknown> = {}) => ({
	kind: 'build',
	ref: 'build-2.15.2',
	verifiedAt: NOW,
	verified: true,
	version: '2.15.2',
	taskId: 'task-123',
	projectId: 'proj-1',
	commentId: 'c1',
	revision: 'rev-1',
	...overrides
});

test('maps verified receipts, evidence, compareVersion and env::ver beforeVersion', () => {
	const evidence = makeEvidence();
	const receipt = makeReceipt({ state: 'updated', version: '2.15.2', evidence });
	const comment = {
		id: 'c1',
		projectId: 'proj-1',
		versionId: 'staging::2.15.0',
		revision: 'rev-1',
		status: 'updated',
		visible: true,
		updatedVersion: '2.15.2',
		verifiedEvidence: evidence
	};
	const out = extractCompareComments(
		{ comments: [comment], receipts: { 'idem-key-001': receipt } },
		'proj-1'
	);
	expect(out.comments).toEqual([
		{
			id: 'c1',
			status: 'updated',
			comparedWith: 'e:production',
			readyVersion: '2.15.2',
			finalVersion: '2.15.2',
			version: '2.15.0',
			waitingForOk: undefined
		}
	]);
	expect(out.commentReceipts.c1).toMatchObject({ state: 'updated', verifiedVersion: '2.15.2' });
});

test('fails closed on unverified, mismatched or cross-project claims', () => {
	const taskReceipt = makeReceipt({
		state: 'updated',
		version: '2.15.2',
		evidence: makeEvidence({ taskId: 'other-task' })
	});
	const out = extractCompareComments(
		{
			comments: [
				{
					id: 'c1',
					projectId: 'proj-1',
					versionId: 'staging::unversioned',
					revision: 'rev-1',
					status: 'updated',
					readyVersion: '9.9.9',
					updatedVersion: '2.15.2',
					verifiedEvidence: makeEvidence({ verified: false }),
					taskReceipt
				},
				{ id: 'c-other', projectId: 'other-proj', revision: 'rev-1', status: 'working' }
			]
		},
		'proj-1'
	);
	expect(out.comments).toHaveLength(1);
	expect(out.comments[0]).toMatchObject({
		id: 'c1',
		readyVersion: null,
		finalVersion: null,
		version: null
	});
});
