import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import ScopeSwitch from '../../../src/components/shared-primitives/ScopeSwitch.svelte';
test('ScopeSwitch renders its supplied data and controls', () => {
	const html = render(ScopeSwitch, { props: { scope: 'personal' as const } }).body;
	for (const expected of [
		'aria-label="Work"',
		'aria-label="Personal"',
		'aria-label="All"',
		'aria-pressed="true"'
	])
		expect(html).toContain(expected);
});
