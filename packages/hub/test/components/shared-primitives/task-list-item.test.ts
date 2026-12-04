import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import TaskListItem, {
	example
} from '../../../src/components/shared-primitives/TaskListItem.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('TaskListItem shows the design example', () => {
	const { body } = render(TaskListItem, { props: example });
	expect(visibleText(body)).toBe(
		'Ship the Delta importer Needs you Delta A subsession asks: 14 rows on staging have no customer. Skip them or stop the import? 4 subsessions'
	);
});

test('TaskListItem shows other supplied data without fixed text', () => {
	const props = {
		title: 'Approve the Atlas release candidate',
		stateLabel: 'Waiting on login',
		project: 'Atlas',
		askLabel: 'A subsession asks:',
		question: 'Which build should ship to the pilot group?',
		subsessionsLabel: '1 subsession'
	};
	const { body } = render(TaskListItem, { props });
	expect(visibleText(body)).toBe(
		'Approve the Atlas release candidate Waiting on login Atlas A subsession asks: Which build should ship to the pilot group? 1 subsession'
	);
});
