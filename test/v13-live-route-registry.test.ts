import { describe, expect, test } from 'vitest';
import { LIVE_REFRESH_INTERVAL_MS } from '../packages/hub/src/lib/preview/v13LinkedSession';
import {
	getLiveRouteBinding,
	listUnconnectedLivePages,
	resolveLiveWrapperView,
	V13_LIVE_ROUTE_REGISTRY
} from '../packages/hub/src/lib/preview/v13LiveRouteRegistry';

describe('v13LiveRouteRegistry (Wave 2 per-page live bindings)', () => {
	test('maps all Wave 2 pages + TasksBoard + ChiefOfStaffWidget using LIVE_REFRESH_INTERVAL_MS', () => {
		expect(getLiveRouteBinding('NeedsYouList')).toMatchObject({ mode: 'device-read', operation: 'openAsks', refreshMs: LIVE_REFRESH_INTERVAL_MS.openAsks });
		expect(getLiveRouteBinding('NeedsYouAnswer')).toMatchObject({ mode: 'device-read', operation: 'openAsks', requiresOpenAsksBeforeSend: true });
		expect(getLiveRouteBinding('Tasks')).toMatchObject({ mode: 'device-read', operation: 'tasksBoard', refreshMs: LIVE_REFRESH_INTERVAL_MS.tasksBoard });
		expect(getLiveRouteBinding('TasksBoard')).toMatchObject({ mode: 'device-read', operation: 'tasksBoard', refreshMs: LIVE_REFRESH_INTERVAL_MS.tasksBoard });
		expect(getLiveRouteBinding('TaskDetail')).toMatchObject({ mode: 'device-read', operation: 'taskDetail', requiresOpenAsksBeforeSend: true });
		expect(getLiveRouteBinding('Reminders')).toMatchObject({ mode: 'device-read', operation: 'reminders', requiresRemindersBeforeSend: true });
		expect(getLiveRouteBinding('Agents')).toMatchObject({ mode: 'device-read', operation: 'agents', refreshMs: LIVE_REFRESH_INTERVAL_MS.agents });
		expect(getLiveRouteBinding('Plans')).toMatchObject({ mode: 'device-read', operation: 'plans', refreshMs: LIVE_REFRESH_INTERVAL_MS.plans });
		expect(getLiveRouteBinding('ChiefOfStaffWidget')).toMatchObject({ mode: 'device-read', operation: 'chiefMessages', refreshMs: LIVE_REFRESH_INTERVAL_MS.chiefMessages });
	});

	test('unconnected pages (including AgentChat/dock) render ONLY "Not connected here yet" in live mode (no samples, no empty lists, no zeros)', () => {
		expect(listUnconnectedLivePages()).toEqual(['AgentChat', 'Home', 'Scheduled', 'Settings', 'Vault']);
		for (const page of ['AgentChat', 'Home', 'Scheduled', 'Settings', 'Vault', 'UnknownPage']) {
			const view = resolveLiveWrapperView(page, true);
			expect(view).toEqual({
				kind: 'unconnected',
				renderPage: false,
				message: 'Not connected here yet',
				liveProps: null
			});
		}
		expect(resolveLiveWrapperView('Home', false)).toEqual({ kind: 'sample', renderPage: true });
	});

	test('project parts routes (including ProjectModuleDetail) require 40-char commit SHA and report "Projects are not connected here"', () => {
		expect(getLiveRouteBinding('Projects')).toMatchObject({ mode: 'project-api', requiresCommitSha: false });
		expect(getLiveRouteBinding('ProjectParts')).toMatchObject({ mode: 'project-api', requiresCommitSha: true });
		expect(getLiveRouteBinding('ProjectModuleDetail')).toMatchObject({ mode: 'project-api', requiresCommitSha: true, unconnectedMessage: 'Projects are not connected here' });
		expect(Object.keys(V13_LIVE_ROUTE_REGISTRY)).toHaveLength(24);
	});
});
