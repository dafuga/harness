import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAgentsDialogMessageComposer from '../../../src/components/planning-collaboration/HubAgentsDialogMessageComposer.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubAgentsDialogMessageComposer shows the recipient it is given', () => {
	const design = render(HubAgentsDialogMessageComposer, {
		props: {
			recipient: 'Chief of Staff',
			placeholder: 'Message Chief of Staff...',
			sendLabel: 'Send'
		}
	});
	expect(visibleText(design.body)).toBe('Chief of Staff');

	const other = render(HubAgentsDialogMessageComposer, {
		props: {
			recipient: 'Project Lead',
			placeholder: 'Message Project Lead...',
			sendLabel: 'Post'
		}
	});
	expect(visibleText(other.body)).toBe('Project Lead');
});
