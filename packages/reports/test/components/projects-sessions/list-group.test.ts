import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ListGroup from '../../../src/components/projects-sessions/hub-home/ListGroup.svelte';

const rows = createRawSnippet(() => ({ render: () => '<div class="li">Row one</div>' }));

test('renders labelled group card with children and omits open button when open is unset', () => {
	const { body } = render(ListGroup, { props: { title: 'Needs you', children: rows } });
	expect(body).toContain('data-harness-component="list-group"');
	expect(body).toContain('class="oh-group"');
	expect(body).toContain('aria-label="Needs you"');
	expect(body).toContain('<h2>Needs you</h2>');
	expect(body).toContain('Row one');
	expect(body).not.toContain('<button');
});

test('renders default Open all or custom label button when open is provided', () => {
	const defaultBtn = render(ListGroup, {
		props: { title: 'Running now', open() {}, children: rows }
	}).body;
	expect(defaultBtn).toContain('>Open all<');

	const customBtn = render(ListGroup, {
		props: { title: 'Next reminders', label: 'All reminders', open() {}, children: rows }
	}).body;
	expect(customBtn).toContain('>All reminders<');
});
