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
import {
	actions,
	liveActions,
	livePersonal,
	personal,
	shellProps,
	view
} from './hub-personal-workspace.fixture';

describe('hubPersonalWorkspace projection and assembly', () => {
	test('alerts always count both work and personal, and tiles split work and personal counts', () => {
		const alerts = buildGlobalAlerts(view, personal);
		expect(alerts.needsYou).toBe(2);
		expect(alerts.remindersDue).toBe(1);
		const tiles = buildDashboardTiles(view, personal);
		const needs = tiles.find((t) => t.id === 'needs-you');
		expect(needs).toMatchObject({ work: 1, personal: 1 });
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
		const { body } = render(HubPersonalWorkspace, { props: { ...shellProps, personal, actions } });
		expect(body).toContain('MOCK');
		expect(body).toContain('Show work, personal or both');
		expect(body).toContain('Reply to Camille about the January visit');
		expect(body).not.toMatch(/data-page="personal"/);
	});

	test.each([
		['the web Hub with nothing stored', livePersonal],
		['the Mac and iPhone apps', null]
	])('on %s, Agents lists the live agents and offers no control it cannot save', (_, snapshot) => {
		const { body } = render(HubPersonalWorkspace, {
			props: { ...shellProps, personal: snapshot, actions: liveActions, initialPage: 'agents' }
		});
		expect(body).toMatch(/<button[^>]*aria-label="Open chat with Atlas"/);
		expect(body).not.toContain('MOCK');
		expect(body).not.toContain('Add agent');
	});

	test('a surface that can save a new agent still offers Add agent', () => {
		const { body } = render(HubPersonalWorkspace, {
			props: { ...shellProps, personal, actions, initialPage: 'agents' }
		});
		expect(body).toContain('Add agent');
	});
});
