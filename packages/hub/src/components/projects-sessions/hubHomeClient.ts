// @harness-uid u_kqbmr6buaf
import type { HomeView } from '$reports/components/projects-sessions/hub-home/hubHomeView.types';
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { workOverview } from '$reports/components/projects-sessions/hub-home/hubHomeStatusText';
import { homeBoard } from '$reports/components/projects-sessions/hub-home/hubHomeMerge';
import * as presentation from '$reports/components/projects-sessions/hub-home/hubHomePresentation';
import type { ProjectSnapshot } from '../../../../desktop/src/models/development-tooling/Desktop.types';
import type { ProjectSummary } from 'collaboration';
import { homeDownloadConfig } from '../../configs/public-site/homeDownloadConfig';
import { homeOutgoingPath } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft';
import type { HomeOutgoingSource } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type { BrowserApi } from '../../utils/browserApi';
import type { ReadHomeResult } from '$reports/components/projects-sessions/hub-home/hubHomeView.types';

function homeBoardSlice(snapshot: OwnerHomeSnapshot | null, settled: boolean, now: number) {
	if (!snapshot) {
		const empty = settled ? [] : null;
		return {
			overview: workOverview(settled ? { status: 'unavailable' } : null, []),
			pastDue: [],
			plans: empty,
			schedule: empty,
			quota: empty
		};
	}
	const routinesConnected =
		Array.isArray(snapshot.providers.routines) &&
		!presentation.staleReading(snapshot.providers.routinesReadAt, now);
	const board = homeBoard(snapshot, routinesConnected, now);
	return {
		overview: workOverview(snapshot.overview, board.pastDue),
		pastDue: board.pastDue,
		plans: snapshot.plans,
		schedule: board.upcoming,
		quota: snapshot.providers.quota
	};
}

function homeProviderSlice(snapshot: OwnerHomeSnapshot | null) {
	if (!snapshot)
		return {
			agents: null,
			openAsks: [],
			reminders: null,
			quotaConnected: false,
			providerPreference: undefined,
			quotaUsage: undefined
		};
	return {
		agents: snapshot.agents,
		openAsks: snapshot.openAsks ?? [],
		reminders: snapshot.reminders ?? null,
		quotaConnected: Array.isArray(snapshot.providers.quota),
		providerPreference: snapshot.providerPreference,
		quotaUsage: snapshot.quotaUsage
	};
}

function homeStatusSlice(
	snapshot: OwnerHomeSnapshot | null,
	home: ReadHomeResult | null,
	live: HomeView['computers'],
	settled: boolean
) {
	const providers = homeProviderSlice(snapshot);
	const linkedComputers = live ? live.linked : 0;
	return {
		...providers,
		agents: providers.agents ?? (settled ? [] : null),
		owner: home ? home.granted : false,
		needsMac: settled && !snapshot && !linkedComputers,
		linkedComputers,
		connectMacHref: homeDownloadConfig.mac.path,
		computers: live,
		projectDirectory: snapshot ? snapshot.projectDirectory : homeSnapshot(home)?.projectDirectory
	};
}

export function buildHubHomeView(input: {
	home: ReadHomeResult | null;
	live: HomeView['computers'];
	snapshot: OwnerHomeSnapshot | null;
	controlled: string[];
	list: ProjectSummary[] | null;
	projectsFailed: boolean;
	projectSnapshots: Record<string, ProjectSnapshot>;
	now: number;
}): HomeView {
	const { home, live, snapshot, controlled, list, projectsFailed, projectSnapshots, now } = input;
	const settled = Boolean(snapshot) || (home !== null && live !== null);
	const boardSlice = homeBoardSlice(snapshot, settled, now);
	const trackerProjects =
		projectsFailed && boardSlice.overview?.status === 'ready' ? boardSlice.overview : null;
	return {
		...boardSlice,
		...homeStatusSlice(snapshot, home, live, settled),
		controlled,
		projects: list,
		projectsFailed,
		trackerProjects,
		projectSnapshots,
		work: presentation.soonestWork(boardSlice.overview),
		trackerConnected: boardSlice.overview?.status === 'ready',
		now
	};
}

/** The owner projection uses a successful response with a neutral body when unavailable. */
export async function readHome(api: BrowserApi): Promise<ReadHomeResult> {
	try {
		return await api.get<ReadHomeResult>('/api/hub-home');
	} catch {
		return { granted: false, snapshot: null, transient: true };
	}
}

export function homeSnapshot(result: ReadHomeResult | null): OwnerHomeSnapshot | null {
	return result?.granted ? result.snapshot : null;
}

/** Reads and approves drafts with the Hub browser session. */
export function homeOutgoing(api: BrowserApi): HomeOutgoingSource {
	return {
		read: () => api.get(homeOutgoingPath),
		write: (action) => api.send('POST', homeOutgoingPath, action)
	};
}
