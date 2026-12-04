import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubHomeWorkLists, {
	example
} from '../../../src/components/planning-collaboration/HubHomeWorkLists.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('HubHomeWorkLists shows its design', () => {
	const design = render(HubHomeWorkLists, { props: example });
	expect(visibleText(design.body)).toBe(
		'Needs you 3 Open Tasks Approve the Atlas release candidate Atlas · asked 40 min ago Needs you Pick a name for the Birch beta Birch · asked 12 min ago Needs you Sign in to the Cedar store account Cedar · asked 5 min ago Needs you Blocked 4 Open Tasks Ship the Delta importer Delta · waiting on your answer above Blocked Publish the Birch beta Birch · waiting on a name Blocked Renew the Cedar certificate Cedar · waiting on the store login Blocked Reminders due 2 Open Reminders Run the weekly approvals Work · Atlas · Weekly Due now Check the Birch payment balance Work · Birch · Daily Due now Computers 3 Open Computers Laptop 4 sessions · memory almost full Overloaded Studio Mac 3 sessions Fine Server 2 sessions Fine'
	);

	const other = render(HubHomeWorkLists, {
		props: {
			needs: {
				label: 'Needs you',
				count: '1',
				actionLabel: 'Open Tasks',
				rows: [
					{
						title: 'Confirm the Fjord invoice',
						meta: 'Fjord · asked 2 min ago',
						status: 'Needs you'
					}
				]
			},
			blocked: { label: 'Blocked', count: '0', actionLabel: 'Open Tasks', rows: [] },
			reminders: {
				label: 'Reminders due',
				count: '1',
				actionLabel: 'Open Reminders',
				rows: [{ title: 'Water the office plants', meta: 'Home · Weekly', status: 'Due now' }]
			},
			computers: {
				label: 'Computers',
				count: '1',
				actionLabel: 'Open Computers',
				rows: [{ title: 'Desk Mini', meta: '1 session', status: 'Fine' }]
			}
		}
	});
	expect(visibleText(other.body)).toBe(
		'Needs you 1 Open Tasks Confirm the Fjord invoice Fjord · asked 2 min ago Needs you Blocked 0 Open Tasks Reminders due 1 Open Reminders Water the office plants Home · Weekly Due now Computers 1 Open Computers Desk Mini 1 session Fine'
	);
});
