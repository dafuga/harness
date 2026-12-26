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

function bindNavActions(
	state: {
		target: Target | null;
		chosenPage: HubPageId | null;
		scope: HubScope;
		chatAgentId: string | null;
		detailAgentId: string | null;
		homeReplyId: string | null;
	},
	browserStorage: Storage | null,
	user: () => string,
	setScope: (scope: HubScope) => Promise<void>
) {
	const closeDetails = () => {
		state.target = state.chatAgentId = state.detailAgentId = state.homeReplyId = null;
	};
	const changeScope = (next: HubScope) => {
		if (state.scope !== next) closeDetails();
		state.scope = next;
		writeStoredScope(browserStorage, user(), next);
		void setScope(next);
	};
	const navigate = (page: HubPageId) => {
		state.target = null;
		state.chosenPage = page;
		if (page !== 'agents') state.detailAgentId = null;
	};
	const openAgentDetail = (agentId: string) => {
		closeDetails();
		Object.assign(state, { chosenPage: 'agents', detailAgentId: agentId });
	};
	const select = (kind: Target['kind'], id: string) => {
		closeDetails();
		navigate(kind === 'task' ? 'tasks' : 'reminders');
		state.target = { kind, id };
	};
	return {
		closeDetails,
		changeScope,
		navigate,
		openAgentDetail,
		searchActions: {
			openTask: (id: string) => select('task', id),
			openReminder: (id: string) => select('reminder', id),
			openJob: (id: string) => select('job', id),
			openAgent: openAgentDetail
		}
	};
}

function readPageCallback(): ((name: HubPageId | null) => void) | undefined {
	try {
		return getContext<((name: HubPageId | null) => void) | undefined>('harness:page-data');
	} catch {
		return undefined;
	}
}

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
			const remote = personalScope();
			return remote && remote !== 'both' ? remote : readStoredScope(browserStorage, id);
		},
		set scope(scope: HubScope) {
			choice = { user: user(), scope };
		},
		chatAgentId: null as string | null,
		detailAgentId: null as string | null,
		homeReplyId: null as string | null
	});
	const actions = bindNavActions(state, browserStorage, user, setScope);
	const onPage = readPageCallback();
	if (onPage) $effect.pre(() => onPage(state.chosenPage));
	let previous = user();
	$effect(() => {
		const id = user();
		if (id === previous) return;
		[previous, choice] = [id, undefined];
		actions.closeDetails();
	});
	return { state, ...actions };
}
