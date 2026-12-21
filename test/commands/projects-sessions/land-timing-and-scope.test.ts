import { expect, test } from 'vitest';
import { landPullRequest } from '../../../src/workflows/projects-sessions/landPullRequest';
import { base1, createMockLandDeps, head1, lastMain } from './land.fixture';

test('landPullRequest with --pr-diff tests only baseSha..head and posts per-step land timings', async () => {
	let clock = 1000;
	const mock = createMockLandDeps({ lastTested: lastMain });
	mock.deps.now = () => {
		clock += 120;
		return clock;
	};
	const result = await landPullRequest({ pr: 42, item: '70v4h3', prDiff: true }, mock.deps);

	expect(result.status).toBe('merged');
	expect(mock.units.runUnits).toHaveBeenCalledWith({
		worktree: '/tmp/wt-mock',
		commit: head1,
		base: base1,
		against: base1,
		targets: undefined,
		full: undefined,
		share: undefined
	});
	expect(result.steps).toMatchObject({
		prReadMs: expect.any(Number),
		fetchMs: expect.any(Number),
		worktreeMs: expect.any(Number),
		unitsMs: expect.any(Number),
		pushMs: 0,
		mergeMs: expect.any(Number),
		finalizeMs: expect.any(Number)
	});
	expect(mock.notes[0]?.text).toContain('Steps: pr-read');
	expect(mock.notes[0]?.text).toContain('units');
	expect(mock.notes[0]?.text).toContain('2 run, 1 cached');
	expect(mock.notes[0]?.text).toContain('merge');
});
