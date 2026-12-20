import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ScopeSwitch from '../../../src/components/projects-sessions/hub-home/ScopeSwitch.svelte';
import HubScopeSwitch from '../../../src/components/projects-sessions/hub-home/HubScopeSwitch.svelte';

const strip = (html: string) => html.replace(/<!--.*?-->/g, '');

function pressedEntries(html: string) {
	return [...html.matchAll(/data-scope="(\w+)"[^>]*aria-pressed="(\w+)"/g)].map((m) => [
		m[1],
		m[2]
	]);
}

test('default ScopeSwitch renders Work, Personal, Both with only the active scope pressed', () => {
	const html = strip(
		render(ScopeSwitch, { props: { value: 'personal', compact: true, onChange() {} } }).body
	);
	expect(html).toContain('data-harness-component="scope-switch"');
	expect(html).toContain('data-compact="true"');
	expect(html).toContain('class="hs-scope"');
	expect(html).toContain('role="group"');
	expect(html).toContain('aria-label="Show work, personal or both"');
	expect(pressedEntries(html)).toEqual([
		['work', 'false'],
		['personal', 'true'],
		['both', 'false']
	]);
});

test('iconsOnly ScopeSwitch orders All first, keeps accessible names, and shows icons on all three', () => {
	const html = strip(
		render(ScopeSwitch, { props: { value: 'both', iconsOnly: true, onChange() {} } }).body
	);
	expect(html).toContain('class="seg ics"');
	expect(pressedEntries(html)).toEqual([
		['both', 'true'],
		['work', 'false'],
		['personal', 'false']
	]);
	for (const label of ['All', 'Work', 'Personal']) {
		expect(html).toContain(`aria-label="${label}"`);
	}
	expect(html.match(/<svg\b/g)).toHaveLength(3);
	expect(html.match(/class="hs-scope-icon"/g)).toHaveLength(3);
	expect(html).not.toContain('<span>Work</span>');
});

test('HubScopeSwitch forwards props directly to the shared ScopeSwitch', () => {
	const html = strip(render(HubScopeSwitch, { props: { value: 'work', onChange() {} } }).body);
	expect(html).toContain('data-harness-component="scope-switch"');
	expect(pressedEntries(html)).toEqual([
		['work', 'true'],
		['personal', 'false'],
		['both', 'false']
	]);
});
