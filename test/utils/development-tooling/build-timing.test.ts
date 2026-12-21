import { expect, test } from 'vitest';
import { buildTiming, phase, syncPhase } from '../../../src/utils/development-tooling/buildTiming';

test('parallel pages isolate rounds and distinguish skipped phases from measured time', async () => {
	const results = await Promise.all(
		['Tasks', 'Plans'].map((name) =>
			buildTiming(name, async () => {
				await phase('capture', async () => syncPhase('pool', () => 1), name, 1);
				await phase('capture', async () => 2, name, 2);
				return { status: 'passed' };
			})
		)
	);
	for (const { timing, status } of results) {
		expect(status).toBe('passed');
		expect(timing.phases.capture).toEqual(expect.any(Number));
		expect(timing.phases.model).toBeNull();
		expect(
			timing.events.filter((e) => e.phase === 'capture').map((e) => [e.part, e.round])
		).toEqual([
			[timing.page, 1],
			[timing.page, 2]
		]);
		expect(timing.unattributedMs).toBeGreaterThanOrEqual(0);
		expect(timing.unattributedMs).toBeLessThanOrEqual(timing.wallMs);
	}
});
