import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ReminderRowActionButton, {
	examples
} from '../../../src/components/shared-primitives/ReminderRowActionButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const source = readFileSync(
	fileURLToPath(
		new URL(
			'../../../src/components/shared-primitives/ReminderRowActionButton.svelte',
			import.meta.url
		)
	),
	'utf8'
);

/** The CSS rule that starts with `selector`, through its closing brace. */
const ruleOf = (selector: string) => {
	const start = source.indexOf(selector);
	return start < 0 ? '' : source.slice(start, source.indexOf('}', start) + 1);
};

test('ReminderRowActionButton HubRemindersPage variant draws no visible text for either action', () => {
	const actions: Array<{ label: string; size: 'compact' }> = [
		{ label: 'Mark done', size: 'compact' },
		{ label: 'Snooze', size: 'compact' }
	];
	const bodies = actions.map((props) => render(ReminderRowActionButton, { props }).body);
	expect(bodies.map(visibleText)).toEqual(['', '']);
	expect(bodies[0]).toContain('aria-label="Mark done"');
	expect(bodies[1]).toContain('aria-label="Snooze"');
});

test('ReminderRowActionButton compact size adds the compact class and default size does not', () => {
	const compact = render(ReminderRowActionButton, { props: examples.HubRemindersPage }).body;
	const plain = render(ReminderRowActionButton, { props: { label: 'Snooze' } }).body;
	expect(compact).toMatch(/class="[^"]*\bcompact\b/);
	expect(plain).not.toMatch(/class="[^"]*\bcompact\b/);
});

test('ReminderRowActionButton compact rule draws a 44 by 45 pixel action in the grey token', () => {
	const compactRule = ruleOf('.reminder-row-action-button.compact');
	expect(compactRule).toContain('width: 44px;');
	expect(compactRule).toContain('height: 45px;');
	expect(compactRule).toContain('color: var(--hx-color-chip-grey-text);');
	expect(compactRule).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
});

test('ReminderRowActionButton default rule keeps the 48 pixel action that other pages draw', () => {
	const defaultRule = ruleOf('.reminder-row-action-button {');
	expect(defaultRule).toContain('width: 48px;');
	expect(defaultRule).toContain('height: 48px;');
});

test('ReminderRowActionButton variant icon keeps the check shape in the grey token on its tile', () => {
	const body = render(ReminderRowActionButton, { props: examples.HubRemindersPage }).body;
	expect(body).toContain('d="M5 12l5 5 9-10"');
	expect(ruleOf('.reminder-row-action-button-icon')).toContain(
		'color: var(--hx-color-chip-grey-text);'
	);
	expect(ruleOf('.reminder-row-action-button-tile')).toContain(
		'border: 1px solid var(--hx-color-chip-grey-text);'
	);
});
