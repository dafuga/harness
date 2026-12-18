import { afterEach, expect, it } from 'vitest';
import type {
	JobOwnerMode,
	TrackerJobName
} from '../src/lib/projects-sessions/reviews-drafts/jobFence.types';
import { OutgoingDraftJob } from '../src/lib/projects-sessions/reviews-drafts/OutgoingDraftJob';
import { publishApprovedAsks } from '../src/lib/projects-sessions/reviews-drafts/reviewedAsksJob';
import {
	b4ReviewsDraftsFixture,
	SAMPLE_DRAFT_MESSAGE,
	type B4FixtureOptions
} from './support/b4ReviewsDraftsFixture';

const DRAFT_ID_1 = '11111111-1111-4111-8111-111111111111';
const DRAFT_ID_2 = '22222222-2222-4222-8222-222222222222';
const DRAFT_ID_3 = '33333333-3333-4333-8333-333333333333';
const ITEM_ID = 'item000001';
const closers: Array<() => void> = [];

function createFixture(options?: Omit<B4FixtureOptions, 'mock'>) {
	const fx = b4ReviewsDraftsFixture({ mock: true, ...options });
	closers.push(() => fx.close());
	return fx;
}

function handoffOwner(
	fx: ReturnType<typeof createFixture>,
	job: TrackerJobName,
	target: JobOwnerMode
) {
	const gen = fx.fence.ownerOf(job).generation;
	const off = fx.fence.setOwner({ job, owner: 'off', generation: gen });
	expect(off.allowed).toBe(true);
	const next = fx.fence.setOwner({ job, owner: target, generation: off.generation });
	expect(next.allowed).toBe(true);
	return next.generation;
}

function macFence(
	fx: ReturnType<typeof createFixture>,
	job: TrackerJobName,
	action: 'acquire' | 'renew' | 'release' | 'record',
	extra: { generation: number; operation: string }
) {
	return fx.fence.fence({ job, action, holder: 'mac-primary', owner: 'mac', ...extra });
}

function tickWorkerReviews(fx: ReturnType<typeof createFixture>) {
	return publishApprovedAsks({
		sql: fx.sql,
		store: fx.store,
		fence: fx.fence,
		now: fx.now,
		holder: 'worker-reviews'
	});
}

afterEach(() => {
	while (closers.length > 0) closers.pop()?.();
});

it('B4: bumps revision on 503 outage, rejects stale revision retry, and sends once on new approval', async () => {
	const fx = createFixture({ startAt: Date.parse('2026-01-16T11:00:00Z') });
	fx.seedItem(ITEM_ID, { title: 'Outage retry item' });
	await fx.drafts.create(
		{ id: DRAFT_ID_2, itemId: ITEM_ID, message: SAMPLE_DRAFT_MESSAGE },
		{ kind: 'agent', by: 'agent-1' }
	);

	fx.setSinkOutcome('outage');
	const failed = await fx.drafts.send(
		{ id: DRAFT_ID_2, revision: 1 },
		{ kind: 'owner', by: 'Daniel' }
	);
	expect(failed.delivery).toBe('failed');
	expect(failed.revision).toBe(2);
	expect(fx.deliveries).toHaveLength(0);

	fx.setSinkOutcome('online');
	await expect(
		fx.drafts.send({ id: DRAFT_ID_2, revision: 1 }, { kind: 'owner', by: 'Daniel' })
	).rejects.toThrow(/draft changed/);

	const sent = await fx.drafts.send(
		{ id: DRAFT_ID_2, revision: 2 },
		{ kind: 'owner', by: 'Daniel' }
	);
	expect(sent.status).toBe('sent');
	expect(fx.deliveries).toHaveLength(1);
});

it('B4: marks lost-ack unconfirmed and rejects duplicate retries across restart', async () => {
	const fx = createFixture({ startAt: Date.parse('2026-01-16T11:10:00Z') });
	fx.seedItem(ITEM_ID, { title: 'Lost-ack item' });
	await fx.drafts.create(
		{ id: DRAFT_ID_3, itemId: ITEM_ID, message: SAMPLE_DRAFT_MESSAGE },
		{ kind: 'agent', by: 'agent-1' }
	);

	fx.setSinkOutcome('lost-ack');
	const unconfirmed = await fx.drafts.send(
		{ id: DRAFT_ID_3, revision: 1 },
		{ kind: 'owner', by: 'Daniel' }
	);
	expect(unconfirmed.delivery).toBe('unconfirmed');
	expect(fx.deliveries).toHaveLength(1);

	fx.setSinkOutcome('online');
	fx.restart();
	await expect(
		fx.drafts.send({ id: DRAFT_ID_3, revision: 1 }, { kind: 'owner', by: 'Daniel' })
	).rejects.toThrow(/draft changed/);
	expect(fx.deliveries).toHaveLength(1);
});

it('B4: races Mac and Worker on reviews, preserves unrelated Mac jobs, and proves reverse handoff', () => {
	const fx = createFixture({
		startAt: Date.parse('2026-01-16T09:00:00Z'),
		initialOwners: { reviews: 'mac', backup: 'mac' }
	});
	fx.seedItem(ITEM_ID, {
		title: 'Fenced ask',
		chief_review: JSON.stringify({
			mode: 'approved',
			generation: 'gen-race-1',
			at: '2026-01-16T08:30:00Z',
			fields: { needs_daniel: 1, question: 'Race test?' }
		})
	});

	const macLease = macFence(fx, 'reviews', 'acquire', { generation: 0, operation: 'acq-reviews' });
	const backupLease = macFence(fx, 'backup', 'acquire', { generation: 0, operation: 'acq-backup' });
	expect(macLease.allowed && backupLease.allowed).toBe(true);

	expect(tickWorkerReviews(fx).skipped).toBe('fence-denied');
	expect(
		fx.fence.setOwner({ job: 'reviews', owner: 'worker', generation: macLease.generation }).allowed
	).toBe(false);

	expect(
		macFence(fx, 'reviews', 'release', { generation: macLease.generation, operation: 'rel-mac' })
			.allowed
	).toBe(true);
	handoffOwner(fx, 'reviews', 'worker');
	expect(
		macFence(fx, 'backup', 'renew', { generation: backupLease.generation, operation: 'ren-backup' })
			.allowed
	).toBe(true);
	expect(tickWorkerReviews(fx).published).toHaveLength(1);

	const macGen = handoffOwner(fx, 'reviews', 'mac');
	const reacq = macFence(fx, 'reviews', 'acquire', { generation: macGen, operation: 'acq-rev' });
	const dup = macFence(fx, 'reviews', 'record', {
		generation: reacq.generation,
		operation: 'review-publish:item000001:gen-race-1'
	});
	expect(dup.allowed).toBe(false);
	expect(dup.duplicate).toBe(true);
});

it('B4: fences outgoing drafts between Mac and Worker with zero overlap', async () => {
	const fx = createFixture({
		startAt: Date.parse('2026-01-16T09:30:00Z'),
		initialOwners: { drafts: 'mac' }
	});
	fx.seedItem(ITEM_ID, { title: 'Fenced draft' });
	await fx.drafts.create(
		{ id: DRAFT_ID_1, itemId: ITEM_ID, message: SAMPLE_DRAFT_MESSAGE },
		{ kind: 'agent', by: 'agent-1' }
	);
	await expect(
		fx.drafts.send({ id: DRAFT_ID_1, revision: 1 }, { kind: 'owner', by: 'Daniel' })
	).rejects.toThrow(/fence denied/);

	handoffOwner(fx, 'drafts', 'worker');
	const macDraftJob = new OutgoingDraftJob({
		sql: fx.sql,
		store: fx.store,
		fence: fx.fence,
		sink: fx.sink,
		now: fx.now,
		holder: 'mac-drafts',
		owner: 'mac'
	});
	await expect(
		macDraftJob.send({ id: DRAFT_ID_1, revision: 1 }, { kind: 'owner', by: 'Daniel' })
	).rejects.toThrow(/fence denied/);

	const delivered = await fx.drafts.send(
		{ id: DRAFT_ID_1, revision: 1 },
		{ kind: 'owner', by: 'Daniel' }
	);
	expect(delivered.status).toBe('sent');
	expect(fx.deliveries).toHaveLength(1);
});
