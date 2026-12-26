import { expect, test } from 'vitest';
import { cacheKeys } from '../scripts/shared-checks/checkUnitHistory';

test('cache keys walk shared imports once and invalidate only their consumers', () => {
	const shared = 'scripts/shared-checks/checkUnitHistory.ts';
	const graph = new Map([[shared, ['core']]]);
	graph.set('a', [shared, 'leaf']).set('leaf', ['a']);
	const hashes = new Map([shared, 'core', 'a', 'leaf', 'b'].map((file) => [file, '1']));
	const jobs = ['a', 'b'].map((id) => ({ id, files: [id] }));
	const get = graph.get.bind(graph);
	let visits = 0;
	graph.get = (name) => {
		if (name === 'core') visits++;
		return get(name);
	};
	const before = cacheKeys(graph, hashes, jobs);
	expect(visits).toBe(1);
	hashes.set('leaf', '2');
	const after = cacheKeys(graph, hashes, jobs);
	expect(after[0]).not.toBe(before[0]);
	expect(after[1]).toBe(before[1]);
	hashes.set('core', '2');
	expect(cacheKeys(graph, hashes, jobs).every((key, i) => key !== after[i])).toBe(true);
});
