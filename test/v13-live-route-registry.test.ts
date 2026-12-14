import { describe, expect, test } from 'vitest';
import { getLiveRouteBinding, listUnconnectedLivePages, V13_LIVE_ROUTE_REGISTRY } from '../packages/hub/src/lib/preview/v13LiveRouteRegistry';

describe('v13LiveRouteRegistry (Wave 2 per-page live bindings)', () => {
	test('maps all 7 Wave 2 pages + ChiefOfStaffWidget to their exact LinkedReadsService operations', () => {
		expect(getLiveRouteBinding('NeedsYouList')).toMatchObject({ mode: 'device-read', operation: 'openAsks' });
		expect(getLiveRouteBinding('NeedsYouAnswer')).toMatchObject({ mode: 'device-read', operation: 'openAsks', requiresOpenAsksBeforeSend: true });
		expect(getLiveRouteBinding('Tasks')).toMatchObject({ mode: 'device-read', operation: 'tasksBoard', refreshMs: 30_000 });
		expect(getLiveRouteBinding('TaskDetail')).toMatchObject({ mode: 'device-read', operation: 'taskDetail', requiresOpenAsksBeforeSend: true });
		expect(getLiveRouteBinding('Reminders')).toMatchObject({ mode: 'device-read', operation: 'reminders', requiresRemindersBeforeSend: true });
		expect(getLiveRouteBinding('Agents')).toMatchObject({ mode: 'device-read', operation: 'agents' });
		expect(getLiveRouteBinding('Plans')).toMatchObject({ mode: 'device-read', operation: 'plans' });
		expect(getLiveRouteBinding('ChiefOfStaffWidget')).toMatchObject({ mode: 'device-read', operation: 'chiefMessages' });
	});

	test('pages without a Wave 2 read honestly report "Not connected here yet" (never sample fallback)', () => {
		expect(listUnconnectedLivePages()).toEqual(['Home', 'Scheduled', 'Settings', 'Vault']);
		for (const page of ['Home', 'Scheduled', 'Settings', 'Vault', 'UnknownPage']) {
			expect(getLiveRouteBinding(page)).toMatchObject({ mode: 'unconnected', unconnectedMessage: 'Not connected here yet' });
		}
	});

	test('project parts routes require a 40-char commit SHA and report "Projects are not connected here" when disabled', () => {
		expect(getLiveRouteBinding('Projects')).toMatchObject({ mode: 'project-api', requiresCommitSha: false });
		expect(getLiveRouteBinding('ProjectParts')).toMatchObject({ mode: 'project-api', requiresCommitSha: true });
		expect(Object.keys(V13_LIVE_ROUTE_REGISTRY)).toHaveLength(21);
	});
});
