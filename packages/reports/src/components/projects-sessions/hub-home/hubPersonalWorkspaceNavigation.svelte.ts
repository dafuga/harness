// @harness-uid u_bh6qfpwzmq
import { getContext, setContext } from 'svelte';
import type { TaskPreferences } from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
type Target = { kind: 'task' | 'reminder' | 'job'; id: string };
interface Workspace {
	target: () => Target | null;
	navigate: (page: HubPageId) => void;
	change: (preferences: TaskPreferences) => boolean;
}
const key = Symbol('hub-workspace');
export const provideWorkspace = (host: Workspace) => setContext(key, host);
export const workspaceHost = () => getContext<Workspace | undefined>(key);
import {
	readStoredScope,
	writeStoredScope
} from '../../../lib/projects-sessions/hub-home/hubScope';
import type { HubScope } from '../../../lib/projects-sessions/hub-home/hubScope.types';
import type { HubPageId } from './hubPagesShell.types';

/** Keeps the chosen tab, scope, and overlays for one mounted Home workspace. */
export function hubPersonalWorkspaceNavigation(
	personalScope: () => HubScope | undefined,
	setScope: (scope: HubScope) => Promise<void>,
	accountId: () => string | undefined = () => undefined
) {
	const browserStorage = typeof localStorage !== 'undefined' ? localStorage : null;
	let choice = $state<{ user: string; scope: HubScope }>();
	const user = () => accountId() || 'owner';
	const state = $state({
		target: null as Target | null,
		chosenPage: null as HubPageId | null,
		get scope(): HubScope {
			const id = user();
			if (choice?.user === id) return choice.scope;
			// The live endpoint always sends Both, even when this device saved a narrower view.
			const remote = personalScope();
			return remote && remote !== 'both' ? remote : readStoredScope(browserStorage, id);
		},
		set scope(scope: HubScope) {
			choice = { user: user(), scope };
		},
		chatAgentId: null as string | null,
		detailAgentId: null as string | null,
		homeReplyId: null as string | null,
		vaultOpen: false
	});

	function closeDetails(): void {
		state.target = null;
		state.chatAgentId = null;
		state.detailAgentId = null;
		state.homeReplyId = null;
	}

	let previous = user();
	$effect(() => {
		const id = user();
		if (id !== previous) {
			previous = id;
			choice = undefined;
			closeDetails();
		}
	});

	function changeScope(next: HubScope): void {
		if (state.scope !== next) closeDetails();
		state.scope = next;
		writeStoredScope(browserStorage, user(), next);
		void setScope(next);
	}

	function navigate(page: HubPageId): void {
		state.target = null;
		state.chosenPage = page;
		if (page !== 'agents') state.detailAgentId = null;
	}

	function openAgentDetail(agentId: string): void {
		closeDetails();
		state.chosenPage = 'agents';
		state.detailAgentId = agentId;
	}

	function select(kind: Target['kind'], id: string) {
		closeDetails();
		navigate(kind === 'task' ? 'tasks' : 'reminders');
		state.target = { kind, id };
	}
	const searchActions = {
		openTask: (id: string) => select('task', id),
		openReminder: (id: string) => select('reminder', id),
		openJob: (id: string) => select('job', id),
		openAgent: openAgentDetail
	};
	return { state, changeScope, navigate, openAgentDetail, searchActions };
}
