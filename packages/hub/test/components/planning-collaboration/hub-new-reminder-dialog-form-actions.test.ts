import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubNewReminderDialogFormActions from '../../../src/components/planning-collaboration/HubNewReminderDialogFormActions.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('renders the supplied labels on the native cancel and submit controls', () => {
	const example = render(HubNewReminderDialogFormActions, {
		props: { cancelLabel: 'Cancel', addLabel: 'Add reminder' }
	});
	expect(visibleText(example.body)).toBe('Cancel Add reminder');
	const buttons = example.body.match(/<button\b[^>]*>/g);
	expect(buttons).toHaveLength(2);
	expect(buttons?.[0]).toContain('type="button"');
	expect(buttons?.[1]).toContain('type="submit"');
	expect(buttons?.[1]).not.toMatch(/\s(?:disabled|aria-busy)\b/);

	const other = render(HubNewReminderDialogFormActions, {
		props: { cancelLabel: 'Dismiss', addLabel: 'Save' }
	});
	expect(visibleText(other.body)).toBe('Dismiss Save');
});

test.each([
	{ disabled: true, busy: false },
	{ disabled: false, busy: true }
])('guards submission with disabled=$disabled and busy=$busy', (state) => {
	const { body } = render(HubNewReminderDialogFormActions, {
		props: { cancelLabel: 'Cancel', addLabel: 'Add reminder', ...state }
	});
	const [cancel, submit] = body.match(/<button\b[^>]*>/g) ?? [];
	expect(cancel).not.toMatch(/\s(?:disabled|aria-busy)\b/);
	expect(submit).toMatch(/\sdisabled[\s=>]/);
	expect(submit?.includes('aria-busy="true"')).toBe(state.busy);
});
