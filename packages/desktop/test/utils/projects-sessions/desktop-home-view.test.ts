import { expect, test, vi } from 'vitest';
import { desktopHomeView } from '../../../src/utils/projects-sessions/desktopHomeView';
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
