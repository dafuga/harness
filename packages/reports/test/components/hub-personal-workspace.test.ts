import { describe, expect, test } from 'vitest';
import { render } from 'svelte/server';
import {
	buildAgentDetail,
	buildDashboardTiles,
	buildGlobalAlerts,
	buildReplyPairs,
	mergedAgentSummaries,
	mergedCalendarEntries
} from '../../src/components/projects-sessions/hub-home/hubPersonalWorkspace';
import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import { actions, personal, view } from './hub-personal-workspace.fixture';
import { livePersonal, liveView } from './hub-personal-live.fixture';

const send = async () => ({ id: 'r1', status: 'sent' as const, messageId: 'm1' });

describe('hubPersonalWorkspace projection and assembly', () => {
	test('alerts always count both work and personal, and tiles split work and personal counts', () => {
		const alerts = buildGlobalAlerts(view, personal);
		expect(alerts.needsYou).toBe(2);
		expect(alerts.remindersDue).toBe(1);
		const tiles = buildDashboardTiles(view, personal);
		expect(tiles.find((t) => t.id === 'needs-you')).toMatchObject({ work: 1, personal: 1 });
	});

	test('merges work and personal agents, agent detail, calendar entries, and reply pairs', () => {
		const agents = mergedAgentSummaries(view, personal);
		expect(agents.map((a) => a.id)).toEqual(['atlas', 'dad', 'family']);
		expect(agents.find((a) => a.id === 'dad')?.status.label).toBe('Your move');
		const detail = buildAgentDetail('dad', view, personal);
		expect(detail?.tools.length).toBe(3);
		expect(detail?.channels[0]?.title).toBe('Family chess');
		expect(mergedCalendarEntries(view, personal)).toHaveLength(2);
		expect(buildReplyPairs(personal)).toHaveLength(1);
	});

	test('renders HubPersonalWorkspace with MOCK badge, scope switch, no Personal nav, and reply card', () => {
		const { body } = render(HubPersonalWorkspace, {
			props: { view, personal, actions, open: () => {}, send, receipt: send }
		});
		expect(body).toContain('MOCK');
		expect(body).toContain('Show work, personal or both');
		expect(body).toContain('Reply to Camille about the January visit');
		expect(body).not.toMatch(/data-page="personal"/);
	});
});

describe('hubPersonalWorkspace live real data', () => {
	test('computes real personal tiles, areas, calendar task due dates, and personal board tasks', () => {
		const tiles = buildDashboardTiles(liveView, livePersonal);
		expect(tiles.find((t) => t.id === 'needs-you')).toMatchObject({ work: 1, personal: 1 });
		expect(tiles.find((t) => t.id === 'blocked')).toMatchObject({ work: 2, personal: 3 });
		expect(tiles.find((t) => t.id === 'in-progress')).toMatchObject({ work: 1, personal: 1 });
		expect(tiles.find((t) => t.id === 'agents')).toMatchObject({ work: 1, personal: 1 });
		expect(
			mergedAgentSummaries(liveView, livePersonal).find((a) => a.id === 'personal')?.area
		).toBe('personal');
		expect(
			mergedCalendarEntries(liveView, livePersonal).some(
				(e) => e.title === 'Renew passport' && e.area === 'personal'
			)
		).toBe(true);
		const props = {
			view: liveView,
			actions,
			initialPage: 'tasks' as const,
			open: () => {},
			send,
			receipt: send
		};
		const personalTasks = render(HubPersonalWorkspace, {
			props: { ...props, personal: livePersonal }
		}).body;
		expect(personalTasks).toContain('Renew passport');
		expect(personalTasks).not.toContain('No personal tasks open right now.');
		const bothTasks = render(HubPersonalWorkspace, {
			props: { ...props, personal: { ...livePersonal, scope: 'both' } }
		}).body;
		expect(bothTasks).toContain('data-area="personal"');
	});
});
