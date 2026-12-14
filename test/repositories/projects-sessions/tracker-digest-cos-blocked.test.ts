import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	buildTrackerBriefDigest,
	formatTrackerBriefDigest
} from '../../../src/repositories/projects-sessions/tracker-item-read-repository/formatTrackerBriefDigest';
import { insertItem, NOW, trackerReadFixture, UPDATED } from './trackerItemReadFixture';

let fixture: ReturnType<typeof trackerReadFixture>;

beforeEach(() => {
	fixture = trackerReadFixture();
});

afterEach(() => fixture.database.close());

test('surfaces CoS review holds, CoS blockers, and done-blocker waiters in blocked_on_cos', () => {
	insertItem(fixture.database, {
		id: '660ft2aaaa',
		title: 'Vault GitHub runner',
		status: 'done',
		updated_at: UPDATED
	});
	insertItem(fixture.database, {
		id: 'cr990qaaaa',
		title: 'Cloudflare R2 token',
		status: 'blocked',
		blocked_reason: 'waiting on 660ft2',
		updated_at: '2026-11-29T10:00:00.000Z'
	});
	insertItem(fixture.database, {
		id: '8t6rxgaaaa',
		title: 'Nudge free trial',
		status: 'blocked',
		blocked_reason: null,
		updated_at: '2026-11-29T09:00:00.000Z'
	});
	fixture.database.prepare("UPDATE items SET chief_review = ? WHERE id = '8t6rxgaaaa'").run(
		JSON.stringify({
			mode: 'review',
			generation: 'g1',
			at: '2026-11-29T09:00:00.000Z',
			actor: 'nudge',
			fields: { needs_daniel: 1, question: 'Which Google account?' }
		})
	);
	insertItem(fixture.database, {
		id: 'jm978saaaa',
		title: 'Nudge tracking',
		status: 'blocked',
		blocked_reason: 'Waiting on Chief of Staff for dev landing path',
		updated_at: '2026-11-30T09:00:00.000Z'
	});

	const digest = fixture.repository.digest(NOW);
	const cosIds = digest.blocked_on_cos.map((item) => item.id);
	expect(cosIds).toEqual(['8t6rxgaaaa', 'cr990qaaaa', 'jm978saaaa']);
	expect(digest.counts.blocked_on_cos).toBe(3);

	const brief = buildTrackerBriefDigest(digest, []);
	const text = formatTrackerBriefDigest(brief);
	expect(text).toContain('BLOCKED ON CoS (3; review, CoS blockers, and done-blocker waiters)');
	expect(text).toContain('[8t6rxg] Nudge free trial - blocked: awaiting Chief of Staff review');
	expect(text).toContain('[cr990q] Cloudflare R2 token - blocked: waiting on 660ft2');
	expect(text).toContain('[jm978s] Nudge tracking - blocked: Waiting on Chief of Staff');
});
