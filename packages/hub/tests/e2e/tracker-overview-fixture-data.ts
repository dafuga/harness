import type {
	OverviewCard,
	OverviewItem,
	OverviewSnapshot
} from '../../../reports/src/lib/projects-sessions/project-overview/projectOverview.types';

const at = '2026-11-20T10:00:00.000Z';

function item(
	id: string,
	title: string,
	status: OverviewItem['status'],
	live = false
): OverviewItem {
	return { id, title, status, updatedAt: at, due: null, live, stale: false };
}

const cutover = {
	...item('SYN-1', 'Confirm the cutover window', 'in_progress'),
	stage: 'design' as const,
	planning: {
		artifacts: {
			design: {
				summary: 'Review the cutover screens.',
				pages: [
					{
						name: 'Cutover dashboard',
						states: { empty: 'Show the next available window.' },
						links: [
							{
								label: 'Dashboard design',
								url: 'https://example.test/dashboard.png',
								kind: 'image' as const
							}
						]
					}
				]
			}
		},
		promotions: [{ stage: 'design' as const, by: 'fixture-planner', at }]
	}
};
const audit = item('SYN-2', 'Rotate the audit key', 'blocked');
const docs = item('SYN-3', 'Draft the release notes', 'in_progress', true);
const notes = item('SYN-4', 'Summarise the field notes', 'open');
const shipped = item('SYN-5', 'Ship the 2.4 build', 'done');
const base = { liveSessions: 0, updatedAt: at, milestone: null };
const projects: OverviewCard[] = [
	{
		...base,
		agent: 'synthetic-sync',
		state: 'needs-you',
		counts: { open: 0, in_progress: 1, blocked: 0, done: 0 },
		items: [cutover],
		attention: { item: cutover, text: 'Approve the cutover window?' },
		blocked: null
	},
	{
		...base,
		agent: 'synthetic-relay',
		state: 'blocked',
		counts: { open: 0, in_progress: 0, blocked: 1, done: 0 },
		items: [audit],
		attention: null,
		blocked: { item: audit, text: 'Waiting on the audit key rotation' }
	},
	{
		...base,
		agent: 'synthetic-docs',
		state: 'active',
		liveSessions: 1,
		counts: { open: 0, in_progress: 1, blocked: 0, done: 0 },
		items: [docs],
		attention: null,
		blocked: null,
		milestone: { text: 'Drafted the outline', at }
	},
	{
		...base,
		agent: 'synthetic-notes',
		state: 'quiet',
		counts: { open: 1, in_progress: 0, blocked: 0, done: 0 },
		items: [notes],
		attention: null,
		blocked: null
	},
	{
		...base,
		agent: 'synthetic-release',
		state: 'done',
		counts: { open: 0, in_progress: 0, blocked: 0, done: 1 },
		items: [shipped],
		attention: null,
		blocked: null
	}
];

/** Five synthetic projects, one per state, with one computer and one live session. */
export function syntheticOverview(): OverviewSnapshot {
	return {
		status: 'ready',
		projects: structuredClone(projects),
		machines: [
			{ name: 'synthetic-computer', status: 'ok' },
			{ name: 'synthetic-laptop', status: 'busy' }
		],
		liveSessions: 1
	};
}

export const forbidden = {
	status: 403,
	text: 'Forbidden',
	reason: 'The owner endpoint refuses a signed-in account that is not the owner, on purpose.'
};
export const unavailable = {
	status: 503,
	text: 'Service Unavailable',
	reason: 'The owner endpoint answers 503 on purpose when no current snapshot exists.'
};
