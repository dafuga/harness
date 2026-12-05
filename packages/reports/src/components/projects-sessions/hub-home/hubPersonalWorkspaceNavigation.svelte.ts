// @harness-uid u_bh6qfpwzmq
import {
	readStoredScope,
	writeStoredScope
} from '../../../lib/projects-sessions/hub-home/hubScope';
import type { HubScope } from '../../../lib/projects-sessions/hub-home/hubScope.types';
import type { HubPageId } from './hubPagesShell.types';
import { routeAgentChat } from './hubPersonalChatRoute';
import type { AgentChatRoutes } from './hubPersonalChatRoute.types';

/** Keeps the chosen tab, scope, and overlays for one mounted Home workspace. */
export function hubPersonalWorkspaceNavigation(
	personalScope: () => HubScope | undefined,
	setScope: (scope: HubScope) => Promise<void>,
	chatRoutes?: () => Omit<AgentChatRoutes, 'stored'>
) {
	const browserStorage = typeof localStorage !== 'undefined' ? localStorage : null;
	const state = $state({
		chosenPage: null as HubPageId | null,
		scope: personalScope() ?? readStoredScope(browserStorage, 'owner'),
		chatAgentId: null as string | null,
		detailAgentId: null as string | null,
		homeReplyId: null as string | null
	});

	$effect(() => {
		const scope = personalScope();
		if (scope) state.scope = scope;
	});

	function changeScope(next: HubScope): void {
		state.scope = next;
		writeStoredScope(browserStorage, 'owner', next);
		void setScope(next);
	}

	function navigate(page: HubPageId): void {
		state.chosenPage = page;
		if (page !== 'agents') state.detailAgentId = null;
	}

	function openAgentDetail(agentId: string): void {
		state.chatAgentId = null;
		state.chosenPage = 'agents';
		state.detailAgentId = agentId;
	}

	function openChat(agentId: string, trigger?: HTMLElement): void {
		const routes = chatRoutes?.();
		if (!routes) {
			state.chatAgentId = agentId;
			return;
		}
		routeAgentChat(agentId, trigger, {
			...routes,
			stored: (id) => {
				state.chatAgentId = id;
			}
		});
	}

	return { state, changeScope, navigate, openAgentDetail, openChat };
}
