import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import CompareBatch from '../../../src/components/projects-sessions/CompareBatch.svelte';
import { reviewPacket } from '../../../src/components/projects-sessions/hub-home/CompareView';

test('Compare imports only initial, distinct screenshots from one version', () => {
	const png = 'iVBORw0KGgoA';
	const page = {
		key: 'a'.repeat(64),
		version: 'v1',
		id: 'page-PlansPage-default-phone',
		reference: png,
		actual: png,
		diff: png,
		build: { previous: null, match: 90, design: 'b'.repeat(64) }
	};
	const layout = { ...page, key: 'c'.repeat(64), id: 'component-AppShell-plans-default-phone' };
	expect(reviewPacket([page, layout])).toEqual([page, layout]);
	for (const bad of [
		page,
		{ ...layout, version: 'v2' },
		{ ...layout, build: undefined },
		{ ...layout, actual: 'bad' }
	]) {
		expect(() => reviewPacket([page, bad])).toThrow();
	}
	expect(render(CompareBatch).body).toContain('Review batch');
});
