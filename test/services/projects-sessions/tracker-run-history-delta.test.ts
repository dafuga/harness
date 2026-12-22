import { expect, test } from 'vitest';
import { changedRunHistory } from '../../../src/services/projects-sessions/tracker-native-runtime-service/changedRunHistory';

test('sends only new or changed runs after an accepted exchange, and all again hourly', () => {
	let at = 0;
	const history = changedRunHistory(() => at);
	const runs = [
		{ id: 1, state: 'done' },
		{ id: 2, state: 'running' }
	];
	// A failed exchange is never accepted, so the same runs go again.
	expect(history(runs).changed).toEqual(runs);
	const first = history(runs);
	expect(first.changed).toEqual(runs);
	first.accept();
	expect(history(runs).changed).toEqual([]);
	const moved = [runs[0], { id: 2, state: 'done' }, { id: 3, state: 'running' }];
	expect(history(moved).changed).toEqual(moved.slice(1));
	at = 3_600_000;
	expect(history(runs).changed).toEqual(runs);
});
