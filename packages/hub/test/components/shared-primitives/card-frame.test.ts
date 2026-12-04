import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CardFrame from '../../../src/components/shared-primitives/CardFrame.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const designProps = {
	initials: 'CS',
	name: 'Chief of Staff',
	status: 'Working',
	detail: 'Watching 9 sessions · Studio Mac',
	actionLabel: 'Open chat'
};

const otherProps = {
	initials: 'BA',
	name: 'Build Agent',
	status: 'Idle',
	detail: 'Watching 2 sessions · Work Mac',
	actionLabel: 'Open chat'
};

test('CardFrame shows the text of each set of props', () => {
	const shown = [designProps, otherProps].map((props) =>
		visibleText(render(CardFrame, { props }).body)
	);
	expect(shown).toEqual([
		'CS Chief of Staff Working Watching 9 sessions · Studio Mac Open chat',
		'BA Build Agent Idle Watching 2 sessions · Work Mac Open chat'
	]);
});
