import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import WayfinderMap from '../../src/components/projects-sessions/hub-home/WayfinderMap.svelte';
import { collectMaps } from '../../src/lib/projects-sessions/hub-home/PlansFactory';
const row = {
	map: 'https://github.com/example/project/issues/12',
	itemId: 'a',
	title: 'Review',
	mapProgress: {
		total: 7,
		done: 3,
		working: 3,
		blocked: 2,
		checkedAt: '2026-12-19T01:00:00Z',
		error: null,
		failedAt: null
	}
};
test('only linked GitHub issues are shown, with the latest counts per task', () => {
	const maps = collectMaps([
		row,
		{ ...row, mapProgress: { ...row.mapProgress, checkedAt: '2026-12-18T01:00:00Z', done: 0 } },
		{ ...row, itemId: 'b', map: 'https://invalid.example/issues/12' }
	]);
	expect(maps.size).toBe(1);
	const html = render(WayfinderMap, { props: { map: maps.get('a')! } }).body;
	for (const value of ['3 of 7 tickets done', '3 working', '2 blocked', row.map])
		expect(html).toContain(value);
});
test('missing and failed readings never present invented progress or raw errors', () => {
	const map = { itemId: 'a', title: 'Review', url: row.map };
	expect(render(WayfinderMap, { props: { map } }).body).toContain('Ticket counts unavailable');
	const html = render(WayfinderMap, {
		props: { map: { ...map, progress: { ...row.mapProgress, error: 'backend details' } } }
	}).body;
	expect(html).toContain('Last known counts');
	expect(html).not.toContain('backend details');
});
