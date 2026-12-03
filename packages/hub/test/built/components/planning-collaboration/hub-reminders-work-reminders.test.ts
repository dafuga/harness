import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubRemindersWorkReminders, {
	example
} from '../../../../src/built/components/planning-collaboration/HubRemindersWorkReminders.svelte';

/** Visible text of a server-rendered body: markup and comments removed, whitespace collapsed. */
function visibleText(body: string): string {
	return body
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

const secondProps = {
	heading: 'Errands',
	count: '2 · 0 due now',
	doneLabel: 'Tick off',
	snoozeLabel: 'Push back',
	rows: [
		{ title: 'Collect the parcel', dueLabel: 'Thu 10 Dec', sourceLabel: 'Home' },
		{ title: 'Book the car service', dueLabel: 'Fri 11 Dec' }
	]
};

describe('HubRemindersWorkReminders', () => {
	test('renders the Work heading, its count and all seven reminder rows from the design example', () => {
		const text = visibleText(render(HubRemindersWorkReminders, { props: example }).body);
		expect(text).toContain('Work');
		expect(text).toContain('7 · 2 due now');
		for (const row of example.rows) {
			expect(text).toContain(row.title);
			expect(text).toContain(row.dueLabel);
			expect(text).toContain(row.sourceLabel);
		}
		expect(text.split('Due now').length - 1).toBe(2);
	});

	test('renders whatever heading, count and rows the composing part passes', () => {
		const text = visibleText(render(HubRemindersWorkReminders, { props: secondProps }).body);
		expect(text).toContain('Errands');
		expect(text).toContain('2 · 0 due now');
		expect(text).toContain('Collect the parcel');
		expect(text).toContain('Thu 10 Dec');
		expect(text).toContain('Home');
		expect(text).toContain('Book the car service');
		expect(text).toContain('Fri 11 Dec');
		expect(text).not.toContain('Work');
		expect(text).not.toContain('Run the weekly approvals');
		expect(text).not.toContain('7 · 2 due now');
	});

	test('gives each row its action labels as accessible names', () => {
		const body = render(HubRemindersWorkReminders, { props: secondProps }).body;
		expect(body.split('aria-label="Tick off"').length - 1).toBe(2);
		expect(body.split('aria-label="Push back"').length - 1).toBe(2);
	});
});
