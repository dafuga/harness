import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import TaskOptionList from '../../../../src/built/components/tasks-duet/TaskOptionList.svelte';

const options = [
	{ id: 'hold', label: 'Wait', explanation: 'Defer the change' },
	{
		id: 'inspect',
		label: 'Review',
		explanation: 'Read https://example.org first',
		recommended: true
	}
];

test('task detail uses the shared native controls with clickable effects and no implicit answer', () => {
	const onChoose = vi.fn();
	const { body } = render(TaskOptionList, { props: { options, onChoose } });
	expect(body).toContain('hh-choices');
	expect(body.indexOf('Review')).toBeLessThan(body.indexOf('Wait'));
	expect(body.match(/Recommended/g)).toHaveLength(1);
	expect(body).toContain('href="https://example.org');
	for (const button of body.match(/<button[^]*?<\/button>/g) ?? [])
		expect(button).not.toContain('<a ');
	expect(onChoose).not.toHaveBeenCalled();
});

test('busy and read-only lists disable every choice', () => {
	for (const props of [{ options }, { options, busy: true, onChoose: vi.fn() }]) {
		expect(render(TaskOptionList, { props }).body.match(/ disabled/g)).toHaveLength(2);
	}
});

test('completed private tasks expose one explicit Reopen button', () => {
	const options = [{ id: 'reopen', label: 'Reopen', explanation: 'Move back to To do' }];
	const onChoose = vi.fn();
	const { body } = render(TaskOptionList, { props: { options, onChoose } });
	expect(body).toContain('Reopen');
	expect(body).toContain('Move back to To do');
	expect(body).not.toContain(' disabled');
	expect(onChoose).not.toHaveBeenCalled();
	for (const props of [{ options }, { options, busy: true, onChoose }]) {
		expect(render(TaskOptionList, { props }).body).toContain(' disabled');
	}
});
