import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubOtherAnswerDialogAgentQuestion, {
	example
} from '../../../src/components/planning-collaboration/HubOtherAnswerDialogAgentQuestion.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubOtherAnswerDialogAgentQuestion shows the agent question from the design example', () => {
	const { body } = render(HubOtherAnswerDialogAgentQuestion, { props: example });
	expect(visibleText(body)).toBe("The agent's question");
});

test('HubOtherAnswerDialogAgentQuestion renders a caller question as escaped text', () => {
	const { body } = render(HubOtherAnswerDialogAgentQuestion, {
		props: { question: 'Ship <b>now</b> & later?' }
	});
	expect(visibleText(body)).toBe('Ship &lt;b>now&lt;/b> &amp; later?');
	expect(body).not.toContain('<b>now</b>');
});
