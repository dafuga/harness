// @harness-uid u_bh6qfpwzmq
import {
	readStoredScope,
	writeStoredScope
} from '../../../lib/projects-sessions/hub-home/hubScope';
import type { HubScope } from '../../../lib/projects-sessions/hub-home/hubScope.types';
import type { HubPageId } from './hubPagesShell.types';

/** Keeps the chosen tab, scope, and overlays for one mounted Home workspace. */
export function hubPersonalWorkspaceNavigation(
	personalScope: () => HubScope | undefined,
	setScope: (scope: HubScope) => Promise<void>
) {
	const browserStorage = typeof localStorage !== 'undefined' ? localStorage : null;
	const state = $state({
		chosenPage: null as HubPageId | null,
		scope: readStoredScope(browserStorage, 'owner'),
		chatAgentId: null as string | null,
		detailAgentId: null as string | null,
		homeReplyId: null as string | null,
		vaultOpen: false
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

	return { state, changeScope, navigate, openAgentDetail };
}
