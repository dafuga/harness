import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubRemindersAttentionChips, {
	example
} from '../../../../src/built/components/planning-collaboration/HubRemindersAttentionChips.svelte';

test('the attention chips show the alert and the three counts from the design', () => {
	const body = render(HubRemindersAttentionChips, { props: example }).body;
	expect(body).toContain('Laptop overloaded');
	expect(body).toContain('3 need you');
	expect(body).toContain('2 reminders due');
	expect(body).toContain('1 login needed');
});

test('the attention chips render whatever chips the composing part passes, in order', () => {
	const other: typeof example = {
		chips: [
			{ label: 'Printer offline', leading: 'monitor' },
			{ label: '5 need you', leading: 'dot' },
			{ label: '0 reminders due', leading: 'dot' }
		]
	};
	const body = render(HubRemindersAttentionChips, { props: other }).body;
	expect(body).toContain('Printer offline');
	expect(body).toContain('5 need you');
	expect(body).toContain('0 reminders due');
	expect(body).not.toContain('Laptop overloaded');
	expect(body).not.toContain('1 login needed');
	expect(body.indexOf('Printer offline')).toBeLessThan(body.indexOf('5 need you'));
});
