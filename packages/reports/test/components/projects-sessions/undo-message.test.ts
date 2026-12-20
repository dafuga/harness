import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import UndoMessage from '../../../src/components/projects-sessions/hub-home/UndoMessage.svelte';

test('renders status announcement without Undo button when no undo handler is supplied', () => {
	const { body } = render(UndoMessage, { props: { message: 'Task completed' } });
	expect(body).toContain('data-harness-component="undo-message"');
	expect(body).toContain('role="status"');
	expect(body).toContain('Task completed');
	expect(body).not.toContain('>Undo<');
});

test('offers Undo button when undo handler is supplied', () => {
	const { body } = render(UndoMessage, { props: { message: 'Archived item', undo() {} } });
	expect(body).toContain('data-harness-component="undo-message"');
	expect(body).toContain('Archived item');
	expect(body).toContain('<button type="button"');
	expect(body).toContain('>Undo<');
});
