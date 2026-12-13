import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubRemindersPage from '../../../src/built/pages/HubLegacyRemindersPage.svelte';

// Hand edit: the page now takes its data as props; the design's sample values are the fixture.
const work = [
	['Run the weekly approvals', 'Due now', 'Atlas · Weekly'],
	['Check the Birch payment balance', 'Due now', 'Birch · Daily'],
	['Renew the Cedar test build', 'Today 18:00', 'Cedar'],
	['Review the Delta store listing', 'Tomorrow 09:00', 'Delta'],
	['Send the Atlas invoice', 'Wed 2 Dec', 'Atlas · Monthly'],
	['Rotate the Birch signing key', 'Fri 4 Dec', 'Birch · Due Mon 7 Dec'],
	['Plan the Cedar January release', 'Mon 7 Dec', 'Cedar']
];
const personal = [
	['Call the garage about the service', 'Today 17:30', 'Car'],
	['Pay the home insurance', 'Tomorrow', 'Due Thu 3 Dec'],
	['Book the dentist', 'Wed 2 Dec', 'Health'],
	['Order a birthday present', 'Mon 7 Dec', 'Family']
];
const rows = (list: string[][]) =>
	list.map(([title, dueLabel, sourceLabel]) => ({ title, dueLabel, sourceLabel }));
const sampleProps = {
	desktopChips: [
		{ label: 'Laptop overloaded', leading: 'monitor' as const },
		{ label: '3 need you', leading: 'dot' as const },
		{ label: '2 reminders due', leading: 'dot' as const },
		{ label: '1 login needed', leading: 'dot' as const }
	],
	phoneChips: [{ label: '2', leading: 'dot' as const }],
	summary: '11 in the next 14 days · 2 due now',
	work: { heading: 'Work', count: '7 · 2 due now', rows: rows(work) },
	personal: { heading: 'Personal', count: '4', rows: rows(personal) },
	helperText:
		'Due first, then by time. A title opens the detail dialog (full text, Done, Snooze until). New reminder opens the Chief of Staff chat with "R'
};
const body = render(HubRemindersPage, { props: sampleProps }).body;

const contractTexts = [
	'Reminders',
	'Laptop overloaded',
	'3 need you',
	'2 reminders due',
	'1 login needed',
	'11 in the next 14 days · 2 due now',
	'New reminder',
	'Work',
	'7 · 2 due now',
	'Run the weekly approvals',
	'Atlas · Weekly',
	'Check the Birch payment balance',
	'Birch · Daily',
	'Renew the Cedar test build',
	'Today 18:00',
	'Review the Delta store listing',
	'Tomorrow 09:00',
	'Send the Atlas invoice',
	'Wed 2 Dec',
	'Atlas · Monthly',
	'Rotate the Birch signing key',
	'Fri 4 Dec',
	'Birch · Due Mon 7 Dec',
	'Plan the Cedar January release',
	'Mon 7 Dec',
	'Personal',
	'4',
	'Call the garage about the service',
	'Today 17:30',
	'Car',
	'Pay the home insurance',
	'Tomorrow',
	'Due Thu 3 Dec',
	'Book the dentist',
	'Health',
	'Order a birthday present',
	'Family',
	'Due first, then by time. A title opens the detail dialog (full text, Done, Snooze until). New reminder opens the Chief of Staff chat with "R'
];

describe('HubRemindersPage visible text', () => {
	test.each(contractTexts)('renders the visible text "%s"', (text) => {
		expect(body).toContain(text);
	});

	test('lists the Work group before the Personal group', () => {
		expect(body.indexOf('Work')).toBeGreaterThan(-1);
		expect(body.indexOf('Work')).toBeLessThan(body.indexOf('Personal'));
	});

	test('lists due-now Work rows before later-dated rows', () => {
		expect(body.indexOf('Run the weekly approvals')).toBeLessThan(
			body.indexOf('Renew the Cedar test build')
		);
	});

	test('phone-only count chips and the phone group subsets are rendered alongside desktop', () => {
		expect(body).toContain('desktop-only');
		expect(body).toContain('phone-only');
	});

	test('an empty group shows its empty line instead of a list', () => {
		const empty = render(HubRemindersPage, {
			props: {
				...sampleProps,
				personal: { ...sampleProps.personal, rows: [], emptyText: 'None yet.' }
			}
		}).body;
		expect(empty).toContain('None yet.');
		expect(empty).not.toContain('Call the garage about the service');
	});

	test('the helper text is wrapped so the phone layout can hide it', () => {
		expect(body).toMatch(/desktop-only[\s\S]*Due first, then by time/);
	});
});

describe('HubRemindersPage styling rules', () => {
	test('uses shared --hx-* tokens and no literal colours', () => {
		const source = readFileSync(
			new URL('../../../src/built/pages/HubLegacyRemindersPage.svelte', import.meta.url),
			'utf8'
		);
		expect(source).toContain('var(--hx-');
		expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
		expect(source).not.toMatch(/\brgba?\(/);
	});
});
