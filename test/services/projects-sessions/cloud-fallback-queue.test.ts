import { expect, test } from 'vitest';
import { CloudFallbackQueueService } from '../../../src/services/projects-sessions/CloudFallbackQueueService';
import type {
	CloudFallbackLease,
	ReconcilablePrimaryStore
} from '../../../src/services/projects-sessions/CloudFallbackQueueService.types';
import { CloudFallbackFenceError } from '../../../src/services/projects-sessions/cloud-fallback-queue/CloudFallbackFenceError';
import { InMemoryCloudFallbackStore } from '../../../src/services/projects-sessions/cloud-fallback-queue/InMemoryCloudFallbackStore';
import type {
	TrackerHubJournalEntry,
	TrackerHubOperation
} from '../../../src/services/projects-sessions/TrackerHubSyncService.types';

const primaryDbId = '73cea478-023e-4957-a660-f666f0dfd7a3';

function makeOp(input: {
	stamp: string;
	node: string;
	itemId: string;
	fields: Record<string, unknown>;
}): TrackerHubOperation {
	const hlc = `${input.stamp}-${input.node}`;
	return {
		op_id: hlc,
		hlc,
		node: input.node,
		item_id: input.itemId,
		fields: input.fields,
		actor: input.node
	};
}

function mockPrimaryStore(
	dbId: string,
	seed: readonly TrackerHubJournalEntry[]
): ReconcilablePrimaryStore & { entries: TrackerHubJournalEntry[] } {
	const entries = [...seed];
	const seen = new Set(entries.map((entry) => entry.op_id));
	let max = entries.reduce((acc, entry) => Math.max(acc, entry.seq), 0);
	return {
		dbId,
		entries,
		maxSeq: () => max,
		applyOps(operations) {
			let applied = 0;
			for (const op of operations) {
				if (seen.has(op.op_id)) continue;
				seen.add(op.op_id);
				max += 1;
				entries.push({ ...op, seq: max });
				applied += 1;
			}
			return applied;
		}
	};
}

function expectFenceError(fn: () => unknown, code: string, status: number): void {
	try {
		fn();
		throw new Error(`expected CloudFallbackFenceError(${code})`);
	} catch (error) {
		expect(error).toBeInstanceOf(CloudFallbackFenceError);
		expect((error as CloudFallbackFenceError).code).toBe(code);
		expect((error as CloudFallbackFenceError).status).toBe(status);
	}
}

function createSeededFixture(clock: number) {
	const initialEntry: TrackerHubJournalEntry = {
		...makeOp({
			stamp: '001797520000001-000001',
			node: 'daniel-primary-mbp',
			itemId: 'bsdqf6cead',
			fields: { title: 'Harness cloud fallback', status: 'open' }
		}),
		seq: 1
	};
	const primary = mockPrimaryStore(primaryDbId, [initialEntry]);
	const store = new InMemoryCloudFallbackStore({
		primaryNode: 'daniel-primary-mbp',
		dbId: primaryDbId,
		baseSeq: 1
	});
	store.mirrorPrimaryOps([initialEntry]);
	const service = new CloudFallbackQueueService({ store, now: () => clock });
	const lease: CloudFallbackLease = {
		node: 'claude-cloud',
		expiresAt: clock + 4 * 3_600_000,
		revoked: false
	};
	return { initialEntry, primary, service, lease };
}

test('failover refuses activation while primary is active or unfenced', () => {
	const store = new InMemoryCloudFallbackStore({
		primaryNode: 'daniel-primary-mbp',
		dbId: primaryDbId,
		baseSeq: 10
	});
	const service = new CloudFallbackQueueService({
		store,
		offlineGraceMs: 300_000,
		now: () => 1_000
	});

	expectFenceError(
		() =>
			service.activateFallback({
				expectedEpoch: 1,
				dbId: primaryDbId,
				baseSeq: 10,
				primaryStopped: false,
				primaryHeartbeatAgeMs: 60_000,
				fenceRecorded: true
			}),
		'primary-still-active',
		409
	);
	expectFenceError(
		() =>
			service.activateFallback({
				expectedEpoch: 1,
				dbId: primaryDbId,
				baseSeq: 10,
				primaryStopped: true,
				fenceRecorded: false
			}),
		'missing-fence-proof',
		409
	);
	expect(service.state()).toMatchObject({ mode: 'primary', epoch: 1 });
});

test('primary offline -> cloud spoke pull/push -> stale primary rejected -> clean reconciliation', () => {
	const { initialEntry, primary, service, lease } = createSeededFixture(1_797_520_000_000);
	const active = service.activateFallback({
		expectedEpoch: 1,
		dbId: primaryDbId,
		baseSeq: 1,
		primaryStopped: true,
		fenceRecorded: true,
		preservedSpokeCursors: { dcnuc3: 1 }
	});
	expect(active).toMatchObject({
		mode: 'cloud-fallback',
		epoch: 2,
		preservedSpokeCursors: { dcnuc3: 1 }
	});

	expect(service.pullForSpoke(lease, 0, 100).ops.map((entry) => entry.item_id)).toEqual([
		'bsdqf6cead'
	]);
	const cloudNote = makeOp({
		stamp: '001797520005000-000001',
		node: 'claude-cloud',
		itemId: 'bsdqf6cead',
		fields: { note: 'Picked up from cloud fallback' }
	});
	const cloudDone = makeOp({
		stamp: '001797520006000-000002',
		node: 'claude-cloud',
		itemId: 'bsdqf6cead',
		fields: { status: 'done' }
	});

	expect(service.pushFromSpoke(lease, [cloudNote, cloudDone])).toMatchObject({
		applied: 2,
		skippedDuplicates: 0,
		epoch: 2
	});
	expect(service.pushFromSpoke(lease, [cloudNote, cloudDone])).toMatchObject({
		applied: 0,
		skippedDuplicates: 2
	});
	expectFenceError(() => service.assertPrimaryCanWrite(1), 'stale-hub-epoch', 409);

	expect(service.reconcilePrimary(primary, 2)).toEqual({
		applied: 2,
		skippedDuplicates: 0,
		reconciledOps: 2,
		nextEpoch: 3,
		baseSeq: 3
	});
	expect(primary.entries.map((entry) => entry.op_id)).toEqual([
		initialEntry.op_id,
		cloudNote.op_id,
		cloudDone.op_id
	]);
	expect(service.state()).toMatchObject({ mode: 'primary', epoch: 3, queuedCount: 0 });
	expect(() => service.assertPrimaryCanWrite(3)).not.toThrow();
});

test('lease expiry, revocation, cross-node forgery, and wrong dbId reconciliation are rejected', () => {
	const clock = 1_797_520_000_000;
	const { service, lease } = createSeededFixture(clock);
	service.activateFallback({
		expectedEpoch: 1,
		dbId: primaryDbId,
		baseSeq: 1,
		primaryStopped: true,
		fenceRecorded: true
	});

	expectFenceError(
		() => service.pullForSpoke({ node: 'claude-cloud', expiresAt: clock - 1, revoked: false }),
		'lease-expired',
		401
	);
	expectFenceError(
		() => service.pullForSpoke({ node: 'claude-cloud', expiresAt: clock + 60_000, revoked: true }),
		'lease-revoked',
		403
	);
	const forged = makeOp({
		stamp: '001797520007000-000001',
		node: 'daniel-primary-mbp',
		itemId: 'bsdqf6cead',
		fields: { status: 'done' }
	});
	expectFenceError(() => service.pushFromSpoke(lease, [forged]), 'invalid-spoke-op', 403);

	const wrongDb = mockPrimaryStore('00000000-0000-0000-0000-000000000000', []);
	expectFenceError(() => service.reconcilePrimary(wrongDb, 2), 'db-id-mismatch', 409);
});
