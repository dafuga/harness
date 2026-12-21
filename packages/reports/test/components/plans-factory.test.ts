import { expect, test } from 'vitest';
import { view } from './hub-personal-workspace.fixture';
import type { HomePlan } from '../../src/lib/projects-sessions/hub-home/hubHome.types';
import {
	buildMapSegments,
	collectMaps,
	isValidMapProgress,
	planCard,
	planPictures
} from '../../src/lib/projects-sessions/hub-home/PlansFactory';

const plan: HomePlan = {
	id: 'p',
	title: 'Build the Hub',
	project: 'Harness',
	state: 'in-review',
	updatedAt: '2026-12-19',
	total: 3,
	done: 1,
	steps: []
};
const owner = {
	...view.agents![0],
	id: 'owner',
	itemId: plan.id,
	state: 'working' as const,
	model: 'Opus'
};

test('planCard words: approved is queued, in-review waits, running waits only for a live owner', () => {
	expect(planCard({ ...plan, state: 'approved' }, [owner])).toMatchObject({
		status: 'queued',
		waiting: false
	});
	expect(planCard(plan, [owner])).toMatchObject({ status: 'needs you', waiting: true });
	const running = { ...plan, state: 'in-progress' as const, planning: undefined };
	expect(planCard(running, [owner])).toMatchObject({ status: 'running', waiting: false });
	expect(planCard(running, [{ ...owner, state: 'needs-you' }])).toMatchObject({
		status: 'needs you',
		waiting: true
	});
	// Denied: an offline owner never makes a running plan wait.
	expect(planCard(running, [{ ...owner, state: 'offline' }]).waiting).toBe(false);
});

test('map progress contract: segment order, validity denial and freshest-link wins', () => {
	expect(buildMapSegments({ total: 9, done: 4, working: 2, you: 1, blocked: 1 })).toEqual([
		'done',
		'done',
		'done',
		'done',
		'working',
		'working',
		'you',
		'blocked',
		'open'
	]);
	expect(buildMapSegments({ total: 0, done: 0 })).toEqual([]);
	expect(isValidMapProgress(undefined)).toBe(false);
	expect(isValidMapProgress({ total: 2, done: 3 } as never)).toBe(false);
	expect(isValidMapProgress({ total: 9, done: 4 } as never)).toBe(true);
	const progress = (done: number, checkedAt: string) => ({
		total: 5,
		done,
		working: 0,
		blocked: 0,
		checkedAt,
		error: null,
		failedAt: null
	});
	const maps = collectMaps([
		{ itemId: 'x', title: 'Bad link', map: 'https://example.org/issues/1' },
		{
			itemId: 'y',
			title: 'Stale',
			map: 'https://github.com/example/hub/issues/1',
			mapProgress: progress(1, '2026-12-20T09:00:00Z')
		},
		{
			itemId: 'y',
			title: 'Fresh',
			map: 'https://github.com/example/hub/issues/2',
			mapProgress: progress(4, '2026-12-20T10:00:00Z')
		}
	]);
	expect([...maps.keys()]).toEqual(['y']);
	expect(maps.get('y')).toMatchObject({ url: 'https://github.com/example/hub/issues/2' });
	expect(maps.get('y')?.progress?.done).toBe(4);
});

test('malformed, credentialed and plain links never become screenshot previews', () => {
	const link = { kind: 'image' as const, label: 'Page', url: 'https://example.org/view.png' };
	const links = [
		{ ...link, url: 'invalid' },
		{ ...link, url: 'https://user@example.org/test.png' },
		{ ...link, kind: 'link' as const },
		{ label: 'Explicit', url: 'https://example.org/path.JPG?version=2' }
	];
	expect(
		planPictures({ ...plan, planning: { promotions: [], artifacts: { design: { links } } } })
	).toEqual([links[3]]);
});

test('planCard carries prototypeReady and clamps invalid comment counts to zero', () => {
	expect(planCard({ ...plan, prototypeReady: true, commentCount: 2 }, [])).toMatchObject({
		prototypeReady: true,
		comments: 2
	});
	expect(planCard({ ...plan, prototypeReady: false, commentCount: -3 }, [])).toMatchObject({
		prototypeReady: false,
		comments: 0
	});
	expect(planCard(plan, [])).toMatchObject({ prototypeReady: false, comments: 0 });
});
