import { homePageData } from '$reports/components/projects-sessions/hub-home/homePageData';
import { expect, test, vi } from 'vitest';
import {
	desktopHomeView,
	nativeTaskCount
} from '../../../src/utils/projects-sessions/desktopHomeView';
import { boardNotice } from '$reports/components/projects-sessions/hub-home/hubHomeBoardText';
import { buildHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/homeTrackerProjection';

test('a Tracker and Hub outage leaves the local workspace available', () => {
	const switchProject = vi.fn();
	const projects = [{ id: 'local-alpha', name: 'Alpha', kind: 'local' as const }];
	const view = desktopHomeView(
		null,
		{
			projects,
			projectListReady: true,
			busy: false,
			switchProject,
			hubProjectListStatus: 'unavailable',
			localProjectListFailed: false
		},
		{ settled: true, now: 0 }
	);

	expect(view.trackerConnected).toBe(false);
	expect(view.native?.notices).toEqual(['Hub projects could not be loaded.']);
	expect(view.native?.projects).toEqual(projects);
	view.native?.openProject('local-alpha');
	expect(switchProject).toHaveBeenCalledWith('local-alpha');
});

const idleWorkspace = {
	projects: [],
	projectListReady: true,
	busy: false,
	switchProject: vi.fn(),
	hubProjectListStatus: 'fresh' as const,
	localProjectListFailed: false
};

test('the signed-in Mac Home lists the personal reminders in its Tracker reading', () => {
	const providers = { quota: null, routines: null, routinesReadAt: null };
	const reminder = {
		itemId: 'walkthedog',
		title: 'Walk the sample dog',
		at: '2026-11-28T09:00:00.000Z',
		repeats: null,
		updatedAt: '2026-11-27T09:00:00.000Z'
	};
	const home = { ...buildHomeSnapshot(null, providers, 0), reminders: [reminder] };

	const view = desktopHomeView(home, idleWorkspace, { settled: true, now: 0 });

	expect(view.reminders).toEqual([reminder]);
	expect(view.openAsks).toEqual([]);
	expect(desktopHomeView(null, idleWorkspace, { settled: true, now: 0 }).reminders).toBeNull();
});

test('the board reads this computer as its one source, and says when it did not answer', () => {
	const providers = { quota: null, routines: null, routinesReadAt: null };
	const home = buildHomeSnapshot(null, providers, 0);
	const read = desktopHomeView(home, idleWorkspace, { settled: true, now: 0 });
	expect(read.computers).toEqual({ linked: 1, answered: 1, snapshot: home });
	expect(boardNotice(read).text).not.toContain('Asking your linked Mac');
	expect(boardNotice(desktopHomeView(null, idleWorkspace, { settled: false, now: 0 })).text).toBe(
		'Reading the tasks on this Mac…'
	);
	expect(
		boardNotice(desktopHomeView(null, idleWorkspace, { settled: true, now: 0, surface: 'phone' }))
	).toEqual({
		text: 'No tasks received. Open Connection in the account menu to check your Mac.'
	});
});

test('native Both counts use the linked reading without a second web workspace', () => {
	const at = '2026-12-20T00:00:00.000Z';
	const providers = { quota: null, routines: null, routinesReadAt: null };
	const home = {
		...buildHomeSnapshot(null, providers, 0),
		reminders: [{ itemId: 'one', title: 'Review', at, repeats: null, updatedAt: at }],
		liveOverview: { readAt: at, hiddenRuns: 0, omittedRows: 0, machines: [], projects: [] }
	};
	for (const surface of ['mac', 'phone'] as const) {
		const native = desktopHomeView(home, idleWorkspace, { settled: true, now: 0, surface });
		const view = { ...native, trackerConnected: true };
		const totals = homePageData(view, null, 'both', () => 2);
		expect(totals).toMatchObject({ reminderCount: 1, agentCount: 0, taskCount: 2 });
		expect(homePageData(view, null, 'personal').taskCount).toBeNull();
		expect(homePageData({ ...view, native: undefined }, null, 'both').taskCount).toBeNull();
		expect(homePageData(native, null, 'both').taskCount).toBeNull();
	}
});

test('native Home does not substitute an empty agent list for a failed computer read', () => {
	const failed = desktopHomeView(null, idleWorkspace, { settled: true, now: 0 });
	const totals = homePageData(failed, null, 'both', nativeTaskCount);
	expect(totals).toMatchObject({ taskCount: null, agentCount: null, reminderCount: null });
});

test('native Home exposes bridge prototypeRequest only when the bridge provides it', () => {
	const without = desktopHomeView(null, idleWorkspace, { settled: true, now: 0 });
	expect('prototypeRequest' in (without.native ?? {})).toBe(false);

	const prototypeRequest = vi.fn(async () => ({ projects: [] }));
	const withBridge = desktopHomeView(
		null,
		{ ...idleWorkspace, bridge: { prototypeRequest } as never },
		{ settled: true, now: 0 }
	);
	expect(
		(withBridge.native as { prototypeRequest?: typeof prototypeRequest }).prototypeRequest
	).toBe(prototypeRequest);
});

test('native Home exposes bridge projectPreviewRequest only when the bridge provides it', () => {
	const without = desktopHomeView(null, idleWorkspace, { settled: true, now: 0 });
	expect('projectPreviewRequest' in (without.native ?? {})).toBe(false);

	const projectPreviewRequest = vi.fn(async () => ({ status: 200, data: {} }));
	const withBridge = desktopHomeView(
		null,
		{ ...idleWorkspace, bridge: { projectPreviewRequest } as never },
		{ settled: true, now: 0 }
	);
	expect(
		(withBridge.native as { projectPreviewRequest?: typeof projectPreviewRequest })
			.projectPreviewRequest
	).toBe(projectPreviewRequest);
});

test('native Home exposes validated view.native.projectPreviewHost only when present', () => {
	const without = desktopHomeView(null, idleWorkspace, { settled: true, now: 0 });
	expect('projectPreviewHost' in (without.native ?? {})).toBe(false);

	const invalid = desktopHomeView(
		null,
		{ ...idleWorkspace, bridge: { projectPreviewHost: 'https://evil.example/x' } as never },
		{ settled: true, now: 0 }
	);
	expect('projectPreviewHost' in (invalid.native ?? {})).toBe(false);

	const withBridge = desktopHomeView(
		null,
		{ ...idleWorkspace, bridge: { projectPreviewHost: 'Hub.Example.Test' } as never },
		{ settled: true, now: 0 }
	);
	expect((withBridge.native as { projectPreviewHost?: string }).projectPreviewHost).toBe(
		'hub.example.test'
	);

	const withReading = desktopHomeView(null, idleWorkspace, {
		settled: true,
		now: 0,
		projectPreviewHost: 'Electron.Example.Test'
	});
	expect((withReading.native as { projectPreviewHost?: string }).projectPreviewHost).toBe(
		'electron.example.test'
	);
});
