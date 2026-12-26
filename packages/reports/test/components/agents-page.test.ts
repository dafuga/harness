import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import { sharedProps, view, personal, overviewWithMaps } from './hub-personal-workspace.fixture';
import { render } from 'svelte/server';
import { test, expect, vi } from 'vitest';
import AgentsPage from '../../src/components/projects-sessions/hub-home/AgentsPage.svelte';
import { hubDockRequest } from '../../src/components/projects-sessions/hub-home/hubDockRequest.svelte';
const agent = {
	id: 'work',
	name: 'Reviewer',
	activity: 'Reviewing a change',
	area: 'work' as const,
	status: { tone: 'working' as const, label: 'Working' },
	followsLabel: ''
};
const live = [{ id: 'work', state: 'working' as const, machine: 'Laptop', model: 'Sample model' }];
const props = { agents: [agent], live, open: vi.fn(), chat: vi.fn() };
const has = (body: string, ...list: string[]) => list.forEach((t) => expect(body).toContain(t));
test('agent cards expose detail and chat separately with the current model and machine', () => {
	const { body } = render(AgentsPage, { props });
	has(body, '1 running', 'Reviewer', 'Reviewing a change', 'Sample model', 'Laptop', 'Open chat');
	has(body, 'Details for Reviewer');
	expect(body).not.toContain('Add agent');
	expect(body).not.toContain('Show more');
	const activity = 'Asked: ' + 'Can we ship the release? '.repeat(30) + 'Final detail';
	const long = render(AgentsPage, { props: { ...props, agents: [{ ...agent, activity }] } }).body;
	expect(long).toContain('Asked: Can we ship');
	expect(long).not.toContain('Final detail');
	expect(long).toContain('aria-expanded="false"');
	expect(long).toContain('Show more');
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
	initialPage: 'agents' | 'home' = 'agents',
	missingAgents = false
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
	const snap = {
		overview: { status: 'unavailable' as const },
		agents: [direct, ...others],
		liveOverview: {
			readAt: direct.since,
			hiddenRuns: 0,
			omittedRows: 0,
			machines: [],
			projects: [
				{
					agent: 'Harness',
					running: 4,
					counts: { open: 2, in_progress: 4, blocked: 0, done: 0 },
					rows: [],
					updatedAt: direct.since
				}
			]
		},
		plans: [],
		scheduled: [],
		providers: { routines: null, quota: null }
	};
	const home = {
		...view,
		owner,
		agents: missingAgents ? null : [direct],
		computers: { linked: 1, answered: 1, snapshot: snap }
	};
	return render(HubPersonalWorkspace, {
		props: { ...sharedProps, initialPage, personal: { ...personal, scope }, view: home }
	}).body;
}

test('work directory includes folded agents and offers chat only for dock-known ones', () => {
	const detach = hubDockRequest.attach(
		() => {},
		() => ['cos', 'project-0']
	);
	let work = '';
	try {
		work = directory(true, 'work');
	} finally {
		detach();
	}
	expect(work).not.toContain('Agent conversations');
	expect(work).not.toContain('Add agent');
	expect(work.replace(/<!--.*?-->/g, '').match(/>\s*Open chat\s*<\/button>/g)).toHaveLength(2);
	expect(work.match(/data-harness-component="agent-card"/g)).toHaveLength(26);
	for (const text of ['24 running', '1 offline', '1 needs you', 'Project 24'])
		expect(work).toContain(text);
	for (const text of [
		'Directory model',
		'Workstation',
		'Review changes',
		'Open chat with Chief of Staff',
		'Open chat with Project 0'
	])
		expect(work).toContain(text);
	for (const text of [
		'Details for Project',
		'Open chat with Project 1',
		'Private thread',
		'Details for Dad'
	])
		expect(work).not.toContain(text);
	expect(directory(true, 'both')).toContain('Details for Dad');
	for (const body of [directory(false, 'work'), directory(true, 'personal')])
		expect(body).not.toContain('Directory model');
});

test('chat has a visible label and progress belongs to the matching item', () => {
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
	const source = { ...props.live[0], itemId: map.itemId };
	function renderMap(itemId: string, question: string | null) {
		const live = [{ ...source, itemId, question }];
		const agents = [{ ...agent, directory: [{ agent, source }] }];
		return render(AgentsPage, {
			props: { ...props, agents, live, overview: overviewWithMaps([map]) }
		}).body;
	}
	const body = renderMap(map.itemId, 'Which option?');
	expect(body).toContain('1 question for you');
	expect(body).not.toContain('Which option?');
	expect(renderMap(map.itemId, null)).not.toContain('question for you');
	expect(renderMap('other', 'Unrelated')).not.toContain('question for you');
	const card = body
		.split('data-harness-component="agent-card"')[1]
		.split('</article>')[0]
		.replace(/<!--.*?-->/gs, '');
	const header = card.split('</div>')[0];
	expect(header).toContain('Details for Reviewer');
	expect(header).toMatch(/data-status="running"[^>]*>\s*Sample model · running\s*<\/span>/);
	expect(card).toMatch(/Reviewing a change.*Laptop.*3 of 7 tickets done.*Open chat with Reviewer/s);
	expect(body.replace(/<!--.*?-->/g, '')).toMatch(
		/aria-label="Open chat with Reviewer"[^>]*>\s*<svg[^>]*aria-hidden="true"[^>]*>.*?<\/svg>\s*Open chat\s*<\/button>/s
	);
});

test('AgentCard groups activity with metadata and uses shared tokens', () => {
	const mk = (id: string, name: string, activity: string, s: 'needs' | 'quiet') => ({
		...agent,
		id,
		name,
		activity,
		status: { tone: s, label: s === 'needs' ? 'Needs you' : 'Idle' }
	});
	const { body } = render(AgentsPage, {
		props: {
			...props,
			agents: [
				mk('cos', 'Chief of Staff', 'Sorting decisions', 'needs'),
				mk('off', 'Monitor', 'Offline until alert', 'quiet')
			],
			live: [
				{ id: 'cos', state: 'needs-you' as const, machine: 'primary-mac', model: 'Opus 5.5' },
				{ id: 'off', state: 'offline' as const, machine: 'nuc', model: 'Gemini' }
			]
		}
	});
	const clean = body.replace(/<!--.*?-->/gs, '');
	expect(clean).toMatch(/class="body[^"]*"[^>]*>.*Sorting decisions.*primary-mac/s);
	expect(clean).toMatch(/data-status="Needs you"[^>]*>\s*Opus 5\.5 · needs you\s*<\/span>/);
	expect(clean).toMatch(/data-status="offline"[^>]*>\s*Gemini · offline\s*<\/span>/);
	expect(clean).not.toContain('Add agent');
	const dir = resolve(import.meta.dirname, '../../src/components/projects-sessions/hub-home');
	const style = (f: string) =>
		readFileSync(resolve(dir, f), 'utf8').match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
	const [pageCss, cardCss] = [style('AgentsPage.svelte'), style('AgentCard.svelte')];
	expect(pageCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
	expect(pageCss).not.toContain('.heading button');
	expect(cardCss).toMatch(/\.chat\s*\{[^}]*display:\s*inline-flex/s);
	expect(cardCss).toMatch(/\.badge\[data-status='Needs you'\][^}]*color-mix/s);
	expect(cardCss).not.toMatch(/\.top\s*\{[^}]*min-height:\s*var\(--hx-space-44\)/s);
});

function agentTile(home: string) {
	return home.split('data-home-tile="agents"')[1]?.split('</button>')[0];
}

test('Home counts directory agents and shows the running task total separately', () => {
	for (const owner of [true, false]) {
		for (const scope of ['work', 'personal', 'both'] as const) {
			const page = directory(owner, scope);
			const cards = page.match(/data-harness-component="agent-card"/g) ?? [];
			const activity = page.match(/\d+ running/)?.[0];
			const home = directory(owner, scope, 'home');
			const tile = agentTile(home);
			expect(tile).toContain('>' + cards.length + '<');
			expect(activity).toBeDefined();
			if (scope === 'personal') expect(tile).toContain('>' + activity + '<');
			else expect(tile).toContain('>4 running tasks<');
			if (scope === 'work') expect(home.split('data-home-tile')[0]).toContain('4 running');
		}
	}
	expect(agentTile(directory(true, 'work', 'home', true))).toContain('Unavailable');
});
