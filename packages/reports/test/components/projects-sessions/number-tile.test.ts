import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NumberTile from '../../../src/components/projects-sessions/hub-home/NumberTile.svelte';

test('renders zero and positive numbers with supplied status text', () => {
	const zero = render(NumberTile, {
		props: { id: 'reminders', label: 'Reminders', number: 0, status: '0 due now', open() {} }
	}).body;
	expect(zero).toContain('data-harness-component="number-tile"');
	expect(zero).toContain('data-home-tile="reminders"');
	expect(zero).toContain('<span>Reminders</span>');
	expect(zero).toContain('<strong>0</strong>');
	expect(zero).toContain('0 due now');

	const positive = render(NumberTile, {
		props: { id: 'tasks', label: 'Tasks', number: 7, status: '2 need you', open() {} }
	}).body;
	expect(positive).toContain('<strong>7</strong>');
	expect(positive).toContain('2 need you');
});

test('renders em dash and Unavailable when number is null without inventing sample data', () => {
	const missing = render(NumberTile, {
		props: { id: 'vault', label: 'Vault', number: null, status: 'waiting for approval', open() {} }
	}).body;
	expect(missing).toContain('data-home-tile="vault"');
	expect(missing).toContain('<strong>—</strong>');
	expect(missing).toContain('Unavailable');
	expect(missing).not.toContain('waiting for approval');
});
