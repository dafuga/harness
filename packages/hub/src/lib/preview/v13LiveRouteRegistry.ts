// Declarative Wave 2 per-page live wrapper registry.
// Every page either maps to ONE LinkedReadsService operation (zero sample fallback) or declares its honest unconnected state.
import { LIVE_REFRESH_INTERVAL_MS } from './v13LinkedSession';

export type LiveReadOperation =
	| 'openAsks'
	| 'tasksBoard'
	| 'taskDetail'
	| 'chiefMessages'
	| 'reminders'
	| 'agents'
	| 'plans';

export type LiveRouteBinding =
	| {
			mode: 'device-read';
			operation: LiveReadOperation;
			refreshMs: number;
			requiresOpenAsksBeforeSend?: boolean;
			requiresRemindersBeforeSend?: boolean;
	  }
	| {
			mode: 'project-api';
			unconnectedMessage: 'Projects are not connected here';
			requiresCommitSha: boolean;
	  }
	| {
			mode: 'unconnected';
			wave: 'wave-4' | 'wave-5' | 'undecided';
			unconnectedMessage: 'Not connected here yet';
	  };

export const V13_LIVE_ROUTE_REGISTRY: Record<string, LiveRouteBinding> = {
	// Wave 2 — encrypted device connection (LinkedReadsService)
	NeedsYouList: { mode: 'device-read', operation: 'openAsks', refreshMs: LIVE_REFRESH_INTERVAL_MS.openAsks },
	NeedsYouAnswer: { mode: 'device-read', operation: 'openAsks', refreshMs: LIVE_REFRESH_INTERVAL_MS.openAsks, requiresOpenAsksBeforeSend: true },
	Tasks: { mode: 'device-read', operation: 'tasksBoard', refreshMs: LIVE_REFRESH_INTERVAL_MS.tasksBoard, requiresOpenAsksBeforeSend: true },
	TasksBoard: { mode: 'device-read', operation: 'tasksBoard', refreshMs: LIVE_REFRESH_INTERVAL_MS.tasksBoard, requiresOpenAsksBeforeSend: true },
	TaskDetail: { mode: 'device-read', operation: 'taskDetail', refreshMs: LIVE_REFRESH_INTERVAL_MS.taskDetail, requiresOpenAsksBeforeSend: true },
	Reminders: { mode: 'device-read', operation: 'reminders', refreshMs: LIVE_REFRESH_INTERVAL_MS.reminders, requiresRemindersBeforeSend: true },
	Agents: { mode: 'device-read', operation: 'agents', refreshMs: LIVE_REFRESH_INTERVAL_MS.agents },
	Plans: { mode: 'device-read', operation: 'plans', refreshMs: LIVE_REFRESH_INTERVAL_MS.plans },
	ChiefOfStaffWidget: { mode: 'device-read', operation: 'chiefMessages', refreshMs: LIVE_REFRESH_INTERVAL_MS.chiefMessages },

	// Not connected yet in Wave 2 — wrapper renders ONLY "Not connected here yet" (no samples, no empty lists, no zeros)
	AgentChat: { mode: 'unconnected', wave: 'wave-4', unconnectedMessage: 'Not connected here yet' },
	Home: { mode: 'unconnected', wave: 'wave-5', unconnectedMessage: 'Not connected here yet' },
	Scheduled: { mode: 'unconnected', wave: 'wave-5', unconnectedMessage: 'Not connected here yet' },
	Settings: { mode: 'unconnected', wave: 'wave-5', unconnectedMessage: 'Not connected here yet' },
	Vault: { mode: 'unconnected', wave: 'undecided', unconnectedMessage: 'Not connected here yet' },

	// Project / Explorer APIs — collaboration-disabled shows "Projects are not connected here"; parts require 40-char commit SHA
	Projects: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: false },
	ProjectDetail: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: false },
	ProjectParts: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: true },
	ProjectPages: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: true },
	ProjectPageDetail: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: true },
	ProjectComponents: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: true },
	ProjectComponentDetail: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: true },
	ProjectFactories: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: true },
	ProjectFactoryDetail: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: true },
	ProjectModuleDetail: { mode: 'project-api', unconnectedMessage: 'Projects are not connected here', requiresCommitSha: true }
};

export function getLiveRouteBinding(pageName: string): LiveRouteBinding {
	return V13_LIVE_ROUTE_REGISTRY[pageName] ?? { mode: 'unconnected', wave: 'undecided', unconnectedMessage: 'Not connected here yet' };
}

export function listUnconnectedLivePages(): string[] {
	return Object.entries(V13_LIVE_ROUTE_REGISTRY)
		.filter(([, b]) => b.mode === 'unconnected')
		.map(([name]) => name);
}

/** Decide what the live wrapper renders for a page: unconnected pages NEVER mount sample data, empty lists, or zeros. */
export function resolveLiveWrapperView(pageName: string, isLiveMode: boolean):
	| { kind: 'sample'; renderPage: true }
	| { kind: 'unconnected'; renderPage: false; message: 'Not connected here yet'; liveProps: null }
	| { kind: 'live-read'; renderPage: true; binding: Exclude<LiveRouteBinding, { mode: 'unconnected' }> } {
	if (!isLiveMode) return { kind: 'sample', renderPage: true };
	const binding = getLiveRouteBinding(pageName);
	if (binding.mode === 'unconnected') {
		return { kind: 'unconnected', renderPage: false, message: binding.unconnectedMessage, liveProps: null };
	}
	return { kind: 'live-read', renderPage: true, binding };
}
