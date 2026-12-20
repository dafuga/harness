// @harness-uid u_xxjw7sfoen
import { openTaskCount } from '$hub/lib/factories/TasksFactory';
import type { HomeTaskCounter } from '$reports/components/projects-sessions/hub-home/homePageData';
import { nativePrototypeReview } from '$reports/lib/projects-sessions/hub-home/nativePrototypeReview';
import { workOverview } from '$reports/components/projects-sessions/hub-home/hubHomeStatusText';
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { homeProviderReadingIsStale } from '$reports/lib/projects-sessions/hub-home/homeProviderPayload';
import { listedHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
import { homeBoard } from '$reports/components/projects-sessions/hub-home/hubHomeMerge';
import { soonestWork } from '$reports/components/projects-sessions/hub-home/hubHomePresentation';
import type { HomeView } from '$reports/components/projects-sessions/hub-home/hubHomeView.types';
import type { DesktopHomeReading } from './desktopHomeView.types';
import { readPreviewHost } from '../../lib/verification-evidence/select-environment/capacitor-account-adapter/projectPreviewValidation';
import type { Workspace } from '../../lib/stores/projects-sessions/workspace.svelte';

const hubNotices = {
	fresh: '',
	offline: 'Showing saved Hub projects.',
	denied: 'Access to Hub projects was refused.',
	unavailable: 'Hub projects could not be loaded.'
};

/** What the board says while the one computer it reads has not answered. */
const unreadNotices = {
	mac: {
		reading: 'Reading the tasks on this Mac…',
		failed:
			'The tasks on this Mac could not be read, so the board is empty. Check that Tracker is running.'
	},
	phone: {
		reading: 'Asking your Mac for its tasks…',
		failed: 'No tasks received. Open Connection in the account menu to check your Mac.'
	}
};

function reviewReader(workspace: Partial<Pick<Workspace, 'snapshot' | 'bridge'>>) {
	const { snapshot, bridge } = workspace;
	if (!bridge || !snapshot) return;
	return nativePrototypeReview(
		bridge,
		() => workspace.snapshot === snapshot && workspace.bridge === bridge,
		snapshot.revision.atTip && snapshot.capabilities?.comments !== false
	);
}
function prototypeTransport(workspace: Partial<Pick<Workspace, 'bridge'>>, hostOverride?: string) {
	const { prototypeRequest, projectPreviewRequest, projectPreviewHost } = workspace.bridge ?? {};
	const host = readPreviewHost(hostOverride ?? projectPreviewHost);
	return {
		...(prototypeRequest ? { prototypeRequest } : {}),
		...(projectPreviewRequest ? { projectPreviewRequest } : {}),
		...(host ? { projectPreviewHost: host } : {})
	};
}
function activeSnapshot(snapshot?: Workspace['snapshot']) {
	return snapshot?.project.id ? { [snapshot.project.id]: snapshot } : {};
}

export function desktopHomeView(
	home: OwnerHomeSnapshot | null,
	workspace: Partial<Pick<Workspace, 'snapshot' | 'bridge'>> &
		Pick<
			Workspace,
			| 'projects'
			| 'projectListReady'
			| 'busy'
			| 'switchProject'
			| 'hubProjectListStatus'
			| 'localProjectListFailed'
		>,
	{ settled, now, surface = 'mac', projectPreviewHost }: DesktopHomeReading
): HomeView {
	const tracker = trackerHome(home, settled, now);
	const notices = [
		hubNotices[workspace.hubProjectListStatus],
		workspace.localProjectListFailed ? 'Projects on this Mac could not be read.' : ''
	].filter(Boolean);
	const native = {
		review: reviewReader(workspace),
		...prototypeTransport(workspace, projectPreviewHost),
		projects: workspace.projectListReady ? workspace.projects : null,
		projectBusy: workspace.busy,
		openProject: (id: string) => void workspace.switchProject(id),
		notices,
		...(home ? {} : { boardNotice: unreadNotices[surface][settled ? 'failed' : 'reading'] })
	};
	return {
		...tracker,
		reminders: home?.reminders ?? null,
		controlled: [],
		projects: [],
		projectsFailed: false,
		native,
		trackerProjects: null,
		projectSnapshots: activeSnapshot(workspace.snapshot),
		work: soonestWork(tracker.overview),
		owner: true,
		needsMac: false,
		linkedComputers: 0,
		// The one computer these apps read is the board's source, as a linked Mac is on the Hub.
		computers: home ? { linked: 1, answered: 1, snapshot: home } : null,
		now
	};
}

function trackerHome(home: OwnerHomeSnapshot | null, settled: boolean, now: number) {
	if (!home) {
		const rows = settled ? [] : null;
		return {
			overview: settled ? { status: 'unavailable' as const } : null,
			agents: rows,
			openAsks: [],
			plans: rows,
			schedule: rows,
			pastDue: [],
			quota: rows,
			projectDirectory: [],
			trackerConnected: false,
			quotaConnected: false
		};
	}
	const { agents, openAsks } = listedHomeSnapshot(home);
	const { overview, plans, providers } = home;
	const routines =
		Array.isArray(providers.routines) && !homeProviderReadingIsStale(providers.routinesReadAt, now);
	const { upcoming, pastDue } = homeBoard(home, routines, now);
	return {
		overview: workOverview(overview, pastDue),
		agents,
		openAsks,
		plans,
		schedule: upcoming,
		pastDue,
		quota: providers.quota ?? [],
		projectDirectory: home.projectDirectory ?? [],
		trackerConnected: overview.status === 'ready',
		quotaConnected: Array.isArray(providers.quota),
		providerPreference: home.providerPreference,
		quotaUsage: home.quotaUsage
	};
}

export const nativeTaskCount: HomeTaskCounter = (view, _personal, scope) =>
	openTaskCount({
		scope,
		openAsks: view.openAsks,
		pastDue: view.pastDue,
		agents: view.agents,
		plans: view.plans,
		schedule: view.schedule,
		now: view.now,
		liveOverview: view.computers?.snapshot?.liveOverview,
		replyPairs: []
	});
