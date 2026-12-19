import { test, expect } from 'vitest';
import { render } from 'svelte/server';
import NumberTile from '../../src/components/projects-sessions/hub-home/NumberTile.svelte';
import { homePageData } from '../../src/components/projects-sessions/hub-home/homePageData';
import type { HomeView } from '../../src/components/projects-sessions/hub-home/hubHomeView.types';

function counts(values: unknown, running = 0) {
	const projects = [{ counts: values, running, rows: [] }];
	const view = {
		openAsks: [],
		agents: [],
		trackerConnected: true,
		computers: { snapshot: { liveOverview: { projects } } }
	} as unknown as HomeView;
	return homePageData(view, null, 'work');
}
test('incomplete Tracker counts stay unknown while confirmed zero remains visible', () => {
	expect(counts({ blocked: 1 }).taskCount).toBeNull();
	expect(counts({ blocked: 2, open: -1, in_progress: 0 }).taskCount).toBeNull();
	expect(counts({ blocked: 1, open: 2, in_progress: 3 }).taskCount).toBe(6);
	expect(counts({ blocked: 0, open: 0, in_progress: 0 }).taskCount).toBe(0);
	expect(counts(undefined, NaN).runningCount).toBeNull();
});
test.each([NaN, Infinity, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])(
	'does not display invalid count %s',
	(number) => {
		const html = render(NumberTile, {
			props: { id: 'tasks', label: 'Tasks', number, status: 'ready', open: () => {} }
		}).body;
		expect(html).toContain('Unavailable');
		expect(html).not.toContain('ready');
	}
);
