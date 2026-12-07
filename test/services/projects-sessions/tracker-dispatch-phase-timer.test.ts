import { expect, test } from 'vitest';
import { TrackerDispatchPhaseTimer } from '../../../src/services/projects-sessions/trackerDispatchPhaseTimer';

test('phase timings name finished phases and the one still running', async () => {
	let now = 0;
	const timer = new TrackerDispatchPhaseTimer(() => now);
	await timer.time('refresh', async () => {
		now += 42_000;
	});
	let release!: () => void;
	const queue = timer.time('queue', () => new Promise<void>((resolve) => (release = resolve)));
	now += 3_500;
	expect(timer.total()).toBe(42_000);
	expect(timer.summary()).toBe('refresh 42.0 s, queue still running after 3.5 s');
	timer.reset();
	release();
	await queue;
	expect(timer.summary()).toBe('');
});
