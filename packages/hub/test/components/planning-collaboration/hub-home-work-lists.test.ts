import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubHomeWorkLists, {
	example,
	type WorkPanel
} from '../../../src/components/planning-collaboration/HubHomeWorkLists.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const orion: Record<'needs' | 'blocked' | 'reminders' | 'computers', WorkPanel> = {
	needs: {
		label: 'Needs you',
		count: '1',
		actionLabel: 'Open Tasks',
		rows: [
			{ title: 'Review the Orion invoice', meta: 'Orion · asked 2 h ago', status: 'Needs you' }
		]
	},
	blocked: {
		label: 'Blocked',
		count: '1',
		actionLabel: 'Open Tasks',
		rows: [
			{
				title: 'Migrate the Orion ledger',
				meta: 'Orion · waiting on a key',
				status: 'Blocked',
				tone: 'warning'
			}
		]
	},
	reminders: {
		label: 'Reminders due',
		count: '1',
		actionLabel: 'Open Reminders',
		rows: [
			{
				title: 'Pay the Orion vendor',
				meta: 'Work · Orion · Monthly',
				status: 'Due now',
				tone: 'primary'
			}
		]
	},
	computers: {
		label: 'Computers',
		count: '1',
		actionLabel: 'Open Computers',
		rows: [{ title: 'Build box', meta: '1 session', status: 'Fine', tone: 'success' }]
	}
};

test('HubHomeWorkLists shows the approved Work lists from the example data', () => {
	const { body } = render(HubHomeWorkLists, { props: example });
	expect(visibleText(body)).toBe(
		'Needs you 3 Open Tasks Approve the Atlas release candidate Atlas · asked 40 min ago Needs you ' +
			'Pick a name for the Birch beta Birch · asked 12 min ago Needs you ' +
			'Sign in to the Cedar store account Cedar · asked 5 min ago Needs you ' +
			'Blocked 4 Open Tasks Ship the Delta importer Delta · waiting on your answer above Blocked ' +
			'Publish the Birch beta Birch · waiting on a name Blocked ' +
			'Renew the Cedar certificate Cedar · waiting on the store login Blocked ' +
			'Reminders due 2 Open Reminders Run the weekly approvals Work · Atlas · Weekly Due now ' +
			'Check the Birch payment balance Work · Birch · Daily Due now ' +
			'Computers 3 Open Computers Laptop 4 sessions · memory almost full Overloaded ' +
			'Studio Mac 3 sessions Fine Server 2 sessions Fine'
	);
});

test('HubHomeWorkLists renders different props without fixed content', () => {
	const { body } = render(HubHomeWorkLists, { props: orion });
	expect(visibleText(body)).toBe(
		'Needs you 1 Open Tasks Review the Orion invoice Orion · asked 2 h ago Needs you ' +
			'Blocked 1 Open Tasks Migrate the Orion ledger Orion · waiting on a key Blocked ' +
			'Reminders due 1 Open Reminders Pay the Orion vendor Work · Orion · Monthly Due now ' +
			'Computers 1 Open Computers Build box 1 session Fine'
	);
});
