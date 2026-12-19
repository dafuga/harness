import { render } from 'svelte/server';
import { test, expect, vi } from 'vitest';
import AgentsPage from '../../src/components/projects-sessions/hub-home/AgentsPage.svelte';
const agent = {
	id: 'work',
	name: 'Reviewer',
	activity: 'Reviewing a change',
	area: 'work' as const,
	status: { tone: 'working' as const, label: 'Working' },
	followsLabel: ''
};
const props = {
	agents: [agent],
	live: [{ id: 'work', state: 'working' as const, machine: 'Laptop', model: 'Sample model' }],
	open: vi.fn(),
	chat: vi.fn()
};
test('agent cards expose detail and chat separately with the current model and machine', () => {
	const { body } = render(AgentsPage, { props });
	for (const text of [
		'1 running',
		'Reviewer',
		'Reviewing a change',
		'Sample model',
		'Laptop',
		'Open chat',
		'Details for Reviewer'
	])
		expect(body).toContain(text);
	expect(body).not.toContain('Add agent');
});
test('unavailable agent data differs from an empty list', () => {
	const unavailable = render(AgentsPage, { props: { ...props, agents: [], live: null } }).body;
	expect(unavailable).toContain('Agents unavailable');
	expect(unavailable).not.toContain('0 running');
	expect(render(AgentsPage, { props: { ...props, agents: [], live: [] } }).body).toContain(
		'No agents'
	);
});
