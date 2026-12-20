import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import { sharedProps, view, personal } from './hub-personal-workspace.fixture';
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

function directory(
	owner: boolean,
	scope: 'work' | 'personal' | 'both',
	initialPage: 'agents' | 'home' = 'agents'
) {
	const direct = { ...view.agents![0], id: 'cos', name: 'Chief of Staff' };
	const others = Array.from({ length: 25 }, (_, i) => ({
		...direct,
		id: 'project-' + i,
		name: 'Project ' + i,
		model: 'Directory model',
		machine: 'Workstation',
		state: i === 0 ? ('offline' as const) : ('working' as const),
		itemId: 'project-item-' + i,
		task: 'Review changes',
		question: null,
		messages: [{ id: 'private', text: 'Private thread', from: 'agent' as const, at: direct.since }]
	}));
	const snapshot = {
		overview: { status: 'unavailable' as const },
		agents: [direct, ...others],
		plans: [],
		scheduled: [],
		providers: { routines: null, quota: null }
	};
	const home = {
		...view,
		owner,
		agents: [direct],
		computers: { linked: 1, answered: 1, snapshot }
	};
	return render(HubPersonalWorkspace, {
		props: { ...sharedProps, initialPage, personal: { ...personal, scope }, view: home }
	}).body;
}

test('work directory includes folded agents without adding chat or detail targets', () => {
	const work = directory(true, 'work');
	expect(work.match(/data-harness-component="agent-card"/g)).toHaveLength(26);
	for (const text of [
		'24 running',
		'1 offline',
		'1 needs you',
		'Project 24',
		'Directory model',
		'Workstation',
		'Review changes',
		'Open chat with Chief of Staff'
	])
		expect(work).toContain(text);
	for (const text of [
		'Details for Project',
		'Open chat with Project',
		'Private thread',
		'Details for Dad'
	])
		expect(work).not.toContain(text);
	expect(directory(true, 'both')).toContain('Details for Dad');
	for (const body of [directory(false, 'work'), directory(true, 'personal')])
		expect(body).not.toContain('Directory model');
});

test('chat uses an accessible icon and progress belongs to the matching item', () => {
	const map = {
		itemId: 'ticket',
		title: 'Release plan',
		url: 'https://github.com/example/project/issues/1',
		progress: {
			done: 3,
			total: 7,
			blocked: 0,
			working: 1,
			checkedAt: '2026-12-01',
			error: null,
			failedAt: null
		}
	};
	const { body } = render(AgentsPage, {
		props: {
			...props,
			live: [{ ...props.live[0], itemId: map.itemId }],
			maps: new Map([[map.itemId, map]])
		}
	});
	expect(body).toContain('3 of 7 tickets done');
	expect(body.replace(/<!--.*?-->/g, '')).toMatch(
		/aria-label="Open chat with Reviewer"[^>]*> *<svg/
	);
});

test('Home counts the same agents as the scoped directory', () => {
	for (const scope of ['work', 'personal', 'both'] as const) {
		const cards = directory(true, scope).match(/data-harness-component="agent-card"/g) ?? [];
		const tile = directory(true, scope, 'home')
			.split('data-home-tile="agents"')[1]
			?.split('</button>')[0];
		expect(tile?.includes('>' + cards.length + '<')).toBe(true);
	}
});
