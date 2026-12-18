import { env } from 'node:process';
import { afterEach, expect, it, vi } from 'vitest';
import {
	lisbonSendWindowStart,
	nextLisbonWindowOpen
} from '../src/lib/projects-sessions/reviews-drafts/lisbonSendWindow';
import {
	canonicalDraftBytes,
	sha256Hex
} from '../src/lib/projects-sessions/reviews-drafts/outgoingDraftCodec';
import { publishApprovedAsks } from '../src/lib/projects-sessions/reviews-drafts/reviewedAsksJob';
import {
	handleAgentDraftRoute,
	handleOwnerDraftRoute,
	OUTGOING_DRAFT_OWNER_PATH,
	OUTGOING_DRAFT_SYNC_PATH
} from '../src/lib/projects-sessions/reviews-drafts/reviewsDraftsRoutes';
import {
	b4ReviewsDraftsFixture,
	SAMPLE_DRAFT_MESSAGE,
	type B4FixtureOptions
} from './support/b4ReviewsDraftsFixture';

const DRAFT_ID_1 = '11111111-1111-4111-8111-111111111111';
const ITEM_ID = 'item000001';
const closers: Array<() => void> = [];

function createFixture(options?: Omit<B4FixtureOptions, 'mock'>) {
	const fx = b4ReviewsDraftsFixture({ mock: true, ...options });
	closers.push(() => fx.close());
	return fx;
}

function seedMixedReviews(fx: ReturnType<typeof createFixture>) {
	fx.seedItem('ask0000001', {
		title: 'Approved ask',
		chief_review: JSON.stringify({
			mode: 'approved',
			generation: 'gen-1',
			at: '2026-01-15T22:00:00Z',
			actor: 'Chief of Staff',
			fields: { needs_daniel: 1, question: 'Approve synthetic change?' }
		})
	});
	fx.seedItem('ask0000002', {
		title: 'Held review ask',
		chief_review: JSON.stringify({
			mode: 'review',
			generation: 'gen-2',
			at: '2026-01-15T22:00:00Z',
			fields: { needs_daniel: 1, question: 'Not yet reviewed' }
		})
	});
	fx.seedItem('ask0000003', {
		title: 'Chief-only plumbing ask',
		chief_review: JSON.stringify({
			mode: 'chief-only',
			generation: 'gen-3',
			at: '2026-01-15T22:00:00Z',
			fields: { blocked_reason: 'Tracker plumbing issue' }
		})
	});
	fx.seedItem('ask0000004', { title: 'Unreviewed ask', review_status: 'unreviewed' });
}

function tickReviews(fx: ReturnType<typeof createFixture>, holder = 'worker-reviews') {
	return publishApprovedAsks({
		sql: fx.sql,
		store: fx.store,
		fence: fx.fence,
		now: fx.now,
		holder
	});
}

afterEach(() => {
	vi.restoreAllMocks();
	while (closers.length > 0) closers.pop()?.();
});

it('B4: enforces the mock-mode production guard and makes zero external network calls', () => {
	const prevNodeEnv = env.NODE_ENV;
	const fetchSpy = vi.spyOn(globalThis, 'fetch');
	try {
		env.NODE_ENV = 'production';
		expect(() => b4ReviewsDraftsFixture({ mock: true })).toThrow(/Vitest in test mode/);
	} finally {
		env.NODE_ENV = prevNodeEnv;
	}
	const fx = createFixture();
	expect(fx.logs.some((line) => line.startsWith('[MOCK] Tracker B4'))).toBe(true);
	expect(fetchSpy).not.toHaveBeenCalled();
});

it('B4: holds during Lisbon quiet hours, publishes approved ask once at 08:00, and rejects held/unreviewed asks', () => {
	const fx = createFixture({ startAt: Date.parse('2026-01-15T22:00:00Z') });
	seedMixedReviews(fx);

	const quiet1 = tickReviews(fx);
	expect(quiet1.skipped).toBe('quiet-hours');
	expect(quiet1.nextWindowAt).toBe(Date.parse('2026-01-16T08:00:00Z'));

	fx.setTime(Date.parse('2026-01-16T07:59:59Z'));
	expect(tickReviews(fx).skipped).toBe('quiet-hours');

	fx.setTime(Date.parse('2026-01-16T08:00:00Z'));
	const open = tickReviews(fx);
	expect(open.published.map((p) => p.itemId)).toEqual(['ask0000001']);
	expect(open.rejected).toEqual([
		{ itemId: 'ask0000002', reason: 'held-review' },
		{ itemId: 'ask0000003', reason: 'held-chief-only' },
		{ itemId: 'ask0000004', reason: 'unreviewed' }
	]);

	const row = fx.sql
		.exec<{ state: string }>('SELECT state FROM items WHERE id = ?', 'ask0000001')
		.one();
	const state = JSON.parse(row.state) as Record<string, unknown>;
	expect(state.needs_daniel).toBe(1);
	expect(state.chief_review).toBeNull();

	fx.restart();
	expect(tickReviews(fx, 'worker-reviews-2').published).toHaveLength(0);
});

it('B4: handles Lisbon summer DST boundaries (WEST = UTC+1)', () => {
	expect(lisbonSendWindowStart(Date.parse('2026-07-15T20:59:00Z'))).not.toBeNull();
	expect(lisbonSendWindowStart(Date.parse('2026-07-15T21:00:00Z'))).toBeNull();
	expect(nextLisbonWindowOpen(Date.parse('2026-07-15T21:00:00Z'))).toBe(
		Date.parse('2026-07-16T07:00:00Z')
	);
});

it('B4: enforces fleet vs owner boundaries and delivers only exact approved bytes once', async () => {
	const fx = createFixture({ startAt: Date.parse('2026-01-16T10:00:00Z') });
	fx.seedItem(ITEM_ID, { title: 'Draft parent item' });

	const created = await handleAgentDraftRoute(
		fx.drafts,
		{
			method: 'POST',
			path: OUTGOING_DRAFT_SYNC_PATH,
			body: JSON.stringify({ id: DRAFT_ID_1, itemId: ITEM_ID, message: SAMPLE_DRAFT_MESSAGE })
		},
		'agent-spoke-1'
	);
	expect(created?.status).toBe(201);

	const unauth = await handleOwnerDraftRoute(fx.drafts, {
		method: 'POST',
		path: OUTGOING_DRAFT_OWNER_PATH,
		body: JSON.stringify({ action: 'send', id: DRAFT_ID_1, revision: 1 }),
		ownerVerified: false
	});
	expect(unauth?.status).toBe(403);

	const edited = await fx.drafts.edit(
		{ id: DRAFT_ID_1, revision: 1 },
		{
			to: SAMPLE_DRAFT_MESSAGE.to,
			cc: [],
			subject: 'Edited subject',
			body: 'Approved exact bytes v2'
		},
		{ kind: 'owner', by: 'Daniel' }
	);
	await expect(
		fx.drafts.send({ id: DRAFT_ID_1, revision: 1 }, { kind: 'owner', by: 'Daniel' })
	).rejects.toThrow(/draft changed/);
	await expect(
		fx.drafts.send(
			{ id: DRAFT_ID_1, revision: 2 },
			{ kind: 'owner', by: 'Daniel' },
			{ expectedSha256: '0'.repeat(64) }
		)
	).rejects.toThrow(/hash mismatch/);

	const expectedBytes = canonicalDraftBytes(edited.message);
	const expectedHash = await sha256Hex(expectedBytes);
	const sent = await fx.drafts.send(
		{ id: DRAFT_ID_1, revision: 2 },
		{ kind: 'owner', by: 'Daniel' },
		{ expectedSha256: expectedHash, expectedBytes }
	);
	expect(sent.status).toBe('sent');
	expect(fx.deliveries).toHaveLength(1);
	expect(fx.deliveries[0].bytes).toEqual(expectedBytes);
	expect(fx.deliveries[0].sha256).toBe(expectedHash);
});

it('B4: rejects post-send edits and duplicate sends across restart', async () => {
	const fx = createFixture({ startAt: Date.parse('2026-01-16T10:30:00Z') });
	fx.seedItem(ITEM_ID, { title: 'Post-send guard' });
	await fx.drafts.create(
		{ id: DRAFT_ID_1, itemId: ITEM_ID, message: SAMPLE_DRAFT_MESSAGE },
		{ kind: 'agent', by: 'agent-1' }
	);
	await fx.drafts.send({ id: DRAFT_ID_1, revision: 1 }, { kind: 'owner', by: 'Daniel' });

	await expect(
		fx.drafts.edit(
			{ id: DRAFT_ID_1, revision: 1 },
			{ to: SAMPLE_DRAFT_MESSAGE.to, cc: [], subject: 'Late edit', body: 'Should fail' },
			{ kind: 'owner', by: 'Daniel' }
		)
	).rejects.toThrow(/draft changed/);

	fx.restart();
	await expect(
		fx.drafts.send({ id: DRAFT_ID_1, revision: 1 }, { kind: 'owner', by: 'Daniel' })
	).rejects.toThrow(/draft changed/);
	expect(fx.deliveries).toHaveLength(1);
});
