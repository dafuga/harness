<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	// Keep drafts across window closes only for the lifetime of this workspace.
	import { conversationKey } from './hubHomeMessages';

	class RunDraft {
		text = $state('');
	}

	const byWorkspace = new WeakMap<object, Map<string, RunDraft>>();
	export function runDraft(workspace: object, agent: Parameters<typeof conversationKey>[0]) {
		const key = conversationKey(agent);
		const drafts = byWorkspace.get(workspace) ?? new Map<string, RunDraft>();
		const existing = drafts.get(key);
		if (existing) return existing;
		const draft = new RunDraft();
		drafts.set(key, draft);
		byWorkspace.set(workspace, drafts);
		return draft;
	}
</script>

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

{#snippet thread()}
	{#if live}
		{#each [runDraft(actions, live)] as local (local)}
			<HubDockChat
				bind:draft={local.text}
				agent={live}
				asks={view.openAsks}
				now={view.now}
				{send}
				{receipt}
			/>
		{/each}
	{/if}
{/snippet}
