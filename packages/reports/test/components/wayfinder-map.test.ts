import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import WayfinderMap from '../../src/components/projects-sessions/hub-home/WayfinderMap.svelte';
import {
	buildMapSegments,
	collectMaps
} from '../../src/lib/projects-sessions/hub-home/PlansFactory';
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
	expect(html).toContain('data-field="map-progress"');
	expect(html).toContain('role="img"');
	expect(html).toContain('aria-label="3 of 7 tickets done"');
	const segments = [...html.matchAll(/data-segment="([^"]+)"/g)].map((match) => match[1]);
	expect(segments).toEqual(['done', 'done', 'done', 'working', 'working', 'blocked', 'blocked']);
});
test('segments keep Opus order, cap large maps honestly and omit open overflow', () => {
	expect(buildMapSegments({ total: 6, done: 1, working: 2, you: 1, blocked: 1 })).toEqual([
		'done',
		'working',
		'working',
		'you',
		'blocked',
		'open'
	]);
	const base = { itemId: 'a', title: 'Review', url: row.map };
	const partial = render(WayfinderMap, {
		props: {
			map: {
				...base,
				progress: { ...row.mapProgress, total: 5, done: 2, working: 1, blocked: 0 }
			}
		}
	}).body;
	expect([...partial.matchAll(/data-segment="([^"]+)"/g)].map((match) => match[1])).toEqual([
		'done',
		'done',
		'working',
		'open',
		'open'
	]);
	expect(partial).not.toContain('data-segment="blocked"');

	const complete = render(WayfinderMap, {
		props: {
			map: {
				...base,
				progress: { ...row.mapProgress, total: 4, done: 4, working: 0, blocked: 0 }
			}
		}
	}).body;
	expect(complete.match(/data-segment="done"/g)).toHaveLength(4);
	expect(complete).not.toContain('data-segment="open"');

	const large = render(WayfinderMap, {
		props: {
			map: {
				...base,
				progress: { ...row.mapProgress, total: 100, done: 99, working: 1, blocked: 0 }
			}
		}
	}).body;
	expect(large).toContain('99 of 100 tickets done');
	expect(large.match(/data-segment="/g)).toHaveLength(32);
	expect(large.match(/data-segment="done"/g)).toHaveLength(31);
	expect(large.match(/data-segment="working"/g)).toHaveLength(1);
});
test('zero and invalid counts omit the segmented track', () => {
	const base = { itemId: 'a', title: 'Review', url: row.map };
	const empty = render(WayfinderMap, {
		props: {
			map: {
				...base,
				progress: { ...row.mapProgress, total: 0, done: 0, working: 0, blocked: 0 }
			}
		}
	}).body;
	expect(empty).toContain('0 of 0 tickets done');
	expect(empty).not.toContain('data-field="map-progress"');

	for (const progress of [
		{ ...row.mapProgress, total: 3, done: 4 },
		{ ...row.mapProgress, total: 3, done: -1 }
	]) {
		const invalid = render(WayfinderMap, { props: { map: { ...base, progress } } }).body;
		expect(invalid).toContain('Ticket counts unavailable');
		expect(invalid).not.toContain('data-field="map-progress"');
	}
});
test('missing and failed readings never present invented progress or raw errors', () => {
	const map = { itemId: 'a', title: 'Review', url: row.map };
	expect(render(WayfinderMap, { props: { map } }).body).toContain('Ticket counts unavailable');
	const html = render(WayfinderMap, {
		props: { map: { ...map, progress: { ...row.mapProgress, error: 'backend details' } } }
	}).body;
	expect(html).toContain('Last known counts');
	expect(html).toContain('read 2026-12-19 01:00 UTC');
	expect(html).not.toContain('backend details');
	const noTimestamp = render(WayfinderMap, {
		props: {
			map: {
				...map,
				progress: { ...row.mapProgress, checkedAt: null, failedAt: '2026-12-19T02:00:00Z' }
			}
		}
	}).body;
	expect(noTimestamp).toContain('Last known counts · update unavailable');
	expect(noTimestamp).not.toContain('read ');
});
