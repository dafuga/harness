import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SessionList from '../../../src/components/shared-primitives/SessionList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SessionList shows one session row with its title and origin', () => {
	const { body } = render(SessionList, {
		props: {
			sessions: [{ title: 'Fix the build queue', href: '#queue', origin: 'Mac mini' }]
		}
	});
	expect(visibleText(body)).toBe('Fix the build queue From Mac mini');
});

test('SessionList shows every session row in order', () => {
	const { body } = render(SessionList, {
		props: {
			sessions: [
				{ title: 'Review the invite flow', href: '#invite', origin: 'Laptop' },
				{ title: 'Sync the hub', href: '#sync', origin: 'Server' }
			]
		}
	});
	expect(visibleText(body)).toBe('Review the invite flow From Laptop Sync the hub From Server');
});
