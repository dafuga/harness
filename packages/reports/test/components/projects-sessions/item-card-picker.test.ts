import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ItemCard from '../../../src/components/projects-sessions/hub-home/ItemCard.svelte';
import Picker from '../../../src/components/projects-sessions/hub-home/Picker.svelte';

test('the item card shows its title and quiet line, or that it could not load', () => {
	const html = render(ItemCard, { props: { title: 'Release plan', quiet: '2 of 5 done' } }).body;
	expect(html).toContain('Release plan');
	expect(html).toContain('2 of 5 done');
	expect(render(ItemCard, { props: { title: 'x', error: 'Could not load' } }).body).toContain(
		'Could not load'
	);
});

test('the picker names what it picks and the current choice', () => {
	const html = render(Picker, {
		props: { label: 'Platform', face: 'All', groups: [] }
	}).body;
	expect(html).toContain('Platform: All. Change');
});
