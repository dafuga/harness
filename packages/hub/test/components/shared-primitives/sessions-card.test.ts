import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SessionsCard from '../../../src/components/shared-primitives/SessionsCard.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SessionsCard shows the design example text', () => {
	const { body } = render(SessionsCard, {
		props: {
			heading: 'Running sessions',
			sessions: [{ title: '{session title}', href: '#session', origin: '{origin}' }],
			withoutDetails: '{count} without listed details'
		}
	});
	expect(visibleText(body)).toBe(
		'Running sessions {session title} From {origin} {count} without listed details'
	);
});

test('SessionsCard shows the text it is given', () => {
	const { body } = render(SessionsCard, {
		props: {
			heading: 'Active runs',
			sessions: [
				{ title: 'Build the Hub', href: '#build', origin: 'Mac mini' },
				{ title: 'Review PR', href: '#review', origin: 'Laptop' }
			],
			withoutDetails: '3 without listed details'
		}
	});
	expect(visibleText(body)).toBe(
		'Active runs Build the Hub From Mac mini Review PR From Laptop 3 without listed details'
	);
});
