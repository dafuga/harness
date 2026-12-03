import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersPersonalReminders, {
	example
} from '../../../../src/built/components/planning-collaboration/HubRemindersPersonalReminders.svelte';

test('the personal group shows its label, count and the four rows from the design', () => {
	const body = render(HubRemindersPersonalReminders, { props: example }).body;
	expect(body).toContain('Personal');
	expect(body).toContain('>4<');
	expect(body).toContain('Call the garage about the service');
	expect(body).toContain('Today 17:30');
	expect(body).toContain('Car');
	expect(body).toContain('Pay the home insurance');
	expect(body).toContain('Tomorrow');
	expect(body).toContain('Due Thu 3 Dec');
	expect(body).toContain('Book the dentist');
	expect(body).toContain('Wed 2 Dec');
	expect(body).toContain('Health');
	expect(body).toContain('Order a birthday present');
	expect(body).toContain('Mon 7 Dec');
	expect(body).toContain('Family');
	expect(body.indexOf('Call the garage')).toBeLessThan(body.indexOf('Order a birthday'));
});

test('the personal group renders whatever label, count and rows the composing part passes', () => {
	const other = {
		groupLabel: 'Home',
		count: '2',
		doneLabel: 'Mark done',
		snoozeLabel: 'Snooze reminder',
		rows: [
			{ title: 'Water the plants', dueLabel: 'Fri 4 Dec', sourceLabel: 'Garden' },
			{ title: 'Return the parcel', dueLabel: 'Sat 5 Dec' }
		]
	};
	const body = render(HubRemindersPersonalReminders, { props: other }).body;
	expect(body).toContain('Home');
	expect(body).toContain('>2<');
	expect(body).toContain('Water the plants');
	expect(body).toContain('Fri 4 Dec');
	expect(body).toContain('Garden');
	expect(body).toContain('Return the parcel');
	expect(body).toContain('Sat 5 Dec');
	expect(body).not.toContain('Call the garage about the service');
	expect(body).not.toContain('Personal');
	expect(body).not.toContain('Family');
});
