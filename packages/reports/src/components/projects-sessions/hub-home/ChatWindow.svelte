<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HubPersonalChatOverlay from './HubPersonalChatOverlay.svelte';
	import HubDockChat from './HubDockChat.svelte';
	import { toOutgoingDraft } from './hubPersonalWorkspace';
	import type { PersonalWorkspaceProps } from './hubPersonalWorkspace.types';
	import type { PersonalAgentSummary } from './personalAgents.types';
	import { filterByScope } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	let {
		agent,
		agents,
		scope,
		view,
		actions,
		personal,
		send,
		receipt,
		onOpenDetail,
		onSwitch,
		onClose
	}: Pick<PersonalWorkspaceProps, 'view' | 'actions' | 'personal' | 'send' | 'receipt'> & {
		agent: PersonalAgentSummary;
		agents: PersonalAgentSummary[];
		scope: HubScope;
		onOpenDetail: (id: string) => void;
		onSwitch: (id: string) => void;
		onClose: () => void;
	} = $props();
	const visible = $derived(filterByScope(agents, scope, (a) => a.area));
	const live = $derived(view.agents?.find((a) => a.id === agent.id));
	const drafts = $derived(
		(personal?.drafts ?? []).filter((d) => d.agentId === agent.id).map(toOutgoingDraft)
	);
	const messages = $derived((personal?.messages ?? []).filter((m) => m.agentId === agent.id));
</script>

<hx-div data-part="ChatWindow" style="display: contents">
	<HubPersonalChatOverlay
		{agent}
		{drafts}
		{messages}
		chess={personal?.chess ?? null}
		agents={visible}
		{onSwitch}
		{onOpenDetail}
		{onClose}
		canSend={Boolean(personal?.mock)}
		onSendMessage={actions.sendChat}
		liveChat={live ? thread : undefined}
		draftActions={{
			send: (version) => actions.sendDraft(version.id, version.revision),
			discard: (version) => actions.discardDraft(version.id, version.revision),
			edit: (version, fields) => actions.editDraft(version.id, version.revision, fields.body)
		}}
	/>
</hx-div>

{#snippet thread()}
	{#if live}{#key JSON.stringify([agent.id, live?.itemId, live?.runId])}<HubDockChat
				agent={live}
				asks={view.openAsks}
				now={view.now}
				{send}
				{receipt}
			/>{/key}{/if}
{/snippet}
