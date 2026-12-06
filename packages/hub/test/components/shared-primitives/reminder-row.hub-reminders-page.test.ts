import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ReminderRow, {
	examples
} from '../../../src/components/shared-primitives/ReminderRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const source = readFileSync(
	fileURLToPath(
		new URL('../../../src/components/shared-primitives/ReminderRow.svelte', import.meta.url)
	),
	'utf8'
);

/** The CSS rule whose selector is `selector` at the part's top-level rule indent, through its closing brace. */
const ruleOf = (selector: string) => {
	const start = source.indexOf(`\n\t${selector} {`);
	return start < 0 ? '' : source.slice(start, source.indexOf('}', start) + 1);
};

/** The class names on the row's root element, whatever order its attributes render in. */
const rowClasses = (body: string) => {
	const tag = body.match(/<(?:hx-)?div\b[^>]*data-harness-component="reminder-row"[^>]*>/)?.[0];
	return tag?.match(/\sclass="([^"]*)"/)?.[1]?.split(' ') ?? [];
};

test('ReminderRow HubRemindersPage variant shows the title, due label and meta of two reminders', () => {
	const sets: Array<{ title: string; due: string; meta: string }> = [
		{ title: 'Run the weekly approvals', due: 'Due now', meta: 'Atlas · Weekly' },
		{ title: 'Renew the car insurance', due: 'Wed 2 Dec', meta: 'Car' }
	];
	const texts = sets.map((set) =>
		visibleText(
			render(ReminderRow, {
				props: { ...set, doneLabel: 'Mark done', snoozeLabel: 'Snooze', size: 'compact' }
			}).body
		)
	);
	expect(texts).toEqual([
		'Run the weekly approvals Due now Atlas · Weekly',
		'Renew the car insurance Wed 2 Dec Car'
	]);
});

test('ReminderRow compact size marks the row and names both of its actions', () => {
	expect(examples.HubRemindersPage).toMatchObject({
		title: 'Run the weekly approvals',
		due: 'Due now',
		meta: 'Atlas · Weekly',
		size: 'compact'
	});
	const compact = render(ReminderRow, { props: examples.HubRemindersPage }).body;
	const plain = render(ReminderRow, {
		props: {
			title: 'Pay the car tax',
			due: 'Today 18:00',
			meta: 'Cedar',
			doneLabel: 'Mark done',
			snoozeLabel: 'Snooze'
		}
	}).body;
	expect(rowClasses(compact)).toContain('compact');
	expect(rowClasses(plain)).not.toContain('compact');
	expect(compact).toMatch(/class="reminder-row-action-button[^"]*\bcompact\b/);
	expect(compact).toContain('aria-label="Mark done"');
	expect(compact).toContain('aria-label="Snooze"');
});

test('ReminderRow compact rules draw a 10 pixel muted meta line and a 44 by 45 pixel clock action', () => {
	const metaRule = ruleOf('.reminder-row.compact .reminder-row-meta');
	expect(metaRule).toContain('color: var(--hx-color-text-muted);');
	expect(metaRule).toContain('font-size: 10px;');
	expect(metaRule).toContain('font-weight: 400;');
	expect(metaRule).toContain('letter-spacing: normal;');
	expect(metaRule).toContain('line-height: 14px;');
	const snoozeRule = ruleOf('.reminder-row.compact .reminder-row-snooze');
	expect(snoozeRule).toContain('width: 44px;');
	expect(snoozeRule).toContain('height: 45px;');
	expect(`${metaRule}${snoozeRule}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
});

test('ReminderRow default size keeps the meta line and the 48 pixel clock action other pages draw', () => {
	expect(ruleOf('.reminder-row-meta')).not.toContain('font-size');
	expect(ruleOf('.reminder-row-snooze')).toContain('width: 48px;');
	expect(ruleOf('.reminder-row-snooze')).toContain('height: 48px;');
});
