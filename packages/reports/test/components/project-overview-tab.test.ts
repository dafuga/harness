import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ProjectOverviewTab from '../../src/components/projects-sessions/hub-home/ProjectOverviewTab.svelte';
import ProjectsPage from '../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
import { buildProjectOverview } from '../../src/lib/projects-sessions/hub-home/projectOverviewData';
import { view } from './hub-personal-workspace.fixture';

const orionCard = {
	agent: 'Orion',
	state: 'needs-you' as const,
	liveSessions: 1,
	counts: { open: 3, in_progress: 1, blocked: 2, done: 4 },
	items: [
		{
			id: 't1',
			title: 'Ship Orion overview',
			status: 'in_progress' as const,
			updatedAt: '',
			due: null,
			live: true,
			stale: false
		},
		{
			id: 't2',
			title: 'Finished Orion task',
			status: 'done' as const,
			updatedAt: '',
			due: null,
			live: false,
			stale: false
		}
	],
	attention: null,
	blocked: null,
	milestone: null,
	updatedAt: ''
};

const orionFixture: Partial<typeof view> = {
	projectDirectory: [
		{ name: 'Orion', state: 'needs-you', needsYou: 2 },
		{ name: 'Atlas', state: 'quiet', needsYou: 0 }
	],
	overview: {
		status: 'ready',
		projects: [
			{ ...orionCard, agent: 'Elsewhere', counts: { ...orionCard.counts, open: 99 }, items: [] },
			orionCard
		],
		machines: [],
		liveSessions: 1
	},
	plans: [
		{
			id: 'p1',
			title: 'Orion rollout plan',
			project: 'Orion',
			state: 'in-progress',
			updatedAt: '',
			total: 5,
			done: 2,
			steps: []
		},
		{
			id: 'p2',
			title: 'Elsewhere plan',
			project: 'Elsewhere',
			state: 'draft',
			updatedAt: '',
			total: 3,
			done: 0,
			steps: []
		}
	],
	schedule: [
		{
			id: 'j1',
			title: 'Orion nightly audit',
			at: '',
			agent: 'Orion',
			machine: null,
			source: 'tracker',
			recurring: true,
			paused: false,
			scheduleText: 'Daily'
		}
	],
	agents: [
		{
			id: 'orion',
			name: 'Orion',
			state: 'working',
			sessions: 1,
			tasks: [],
			subAgents: { sessions: 0, tasks: [] },
			itemId: 't1',
			task: 'Ship Orion overview',
			machine: 'mac',
			model: 'Opus',
			since: '',
			question: null,
			messages: []
		}
	]
};

test('Projects shows Overview scoped to the selected Tracker project', () => {
	const html = render(ProjectsPage, { props: { view: { ...view, ...orionFixture } } }).body;
	expect(html).toMatch(/Orion: Needs you · 2 need you.*Choose a project/s);
	expect(html).toMatch(
		/Project sections.*Factories.*Platforms.*aria-pressed="true"[^>]*>Overview/s
	);
	for (const label of [
		'Needs you',
		'In progress',
		'To do',
		'2 blocked',
		'Done',
		'Ship Orion overview',
		'Orion rollout plan',
		'Orion nightly audit',
		'Opus · working'
	])
		expect(html).toContain(label);
	for (const label of ['Finished Orion task', 'Elsewhere plan', '99', 'Find a part'])
		expect(html).not.toContain(label);
});

test('ProjectOverviewTab shows empty states when project has no tasks, plans, jobs or agents', () => {
	const overview = buildProjectOverview(
		{ ...view, agents: [], projectDirectory: [{ name: 'Atlas', state: 'quiet', needsYou: 0 }] },
		'Atlas',
		0
	);
	const html = render(ProjectOverviewTab, { props: { projectName: 'Atlas', overview } }).body;
	expect(html).toContain('No open tasks.');
	expect(html).toContain('No plan yet.');
	expect(html).toContain('No agents on Atlas.');
});
