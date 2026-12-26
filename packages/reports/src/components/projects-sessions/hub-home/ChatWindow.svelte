<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import { openMessageEditor } from '../../../../../hub/src/lib/factories/chatFactory.unsent';
	import { conversationKey } from './hubHomeMessages';

	class RunDraft {
		private value = $state('');
		private editor: ReturnType<typeof openMessageEditor>;
		constructor(editor: ReturnType<typeof openMessageEditor>) {
			this.editor = editor;
			this.value = editor?.text ?? '';
		}
		get text() { return this.value; }
		set text(next: string) {
			this.value = next;
			this.editor?.edit(next);
		}
	}

	const byWorkspace = new WeakMap<object, Map<string, RunDraft>>();
	export function runDraft(workspace: object, agent: Parameters<typeof conversationKey>[0], account = '') {
		const key = JSON.stringify([account, conversationKey(agent)]);
		const drafts = byWorkspace.get(workspace) ?? new Map<string, RunDraft>();
		const existing = drafts.get(key);
		if (existing) return existing;
		const draft = new RunDraft(openMessageEditor(account, agent, () => localStorage));
		drafts.set(key, draft);
		byWorkspace.set(workspace, drafts);
		return draft;
	}
</script>

<script lang="ts">
	import { getContext } from 'svelte';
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
	const account = getContext<(() => string | undefined) | undefined>('harness:workspace-account');
	const visible = $derived(filterByScope(agents, scope, (a) => a.area));
	const live = $derived(view.agents?.find((a) => a.id === agent.id));
	const scopedDrafts = $derived((personal?.drafts ?? []).filter((d) => d.agentId === agent.id));
	const drafts = $derived(scopedDrafts.map(toOutgoingDraft));
	const messages = $derived(
		(personal?.messages ?? [])
			.filter((m) => m.agentId === agent.id)
			.slice()
			.sort((left, right) => {
				const a = Date.parse(left.at);
				const b = Date.parse(right.at);
				return Number.isFinite(a) && Number.isFinite(b) ? a - b : 0;
			})
	);
	const chess = $derived(personal?.chess?.agentId === agent.id ? personal.chess : null);
	const canSend = $derived(Boolean(personal?.mock));

	function assertDraftScope(id: string) {
		if (!scopedDrafts.some((draft) => draft.id === id)) {
			throw new Error('Draft is not in this conversation.');
		}
	}

	async function sendScopedMessage(targetId: string, text: string) {
		if (!canSend || targetId !== agent.id) {
			throw new Error('Personal chat is unavailable for this conversation.');
		}
		await actions.sendChat(agent.id, text);
	}
</script>

<HubPersonalChatOverlay
	part="ChatWindow"
	{agent}
	{drafts}
	{messages}
	{chess}
	agents={visible}
	{onSwitch}
	{onOpenDetail}
	{onClose}
	{canSend}
	onSendMessage={sendScopedMessage}
	liveChat={live ? thread : undefined}
	draftActions={{
		send: async (version) => {
			assertDraftScope(version.id);
			await actions.sendDraft(version.id, version.revision);
		},
		discard: async (version) => {
			assertDraftScope(version.id);
			await actions.discardDraft(version.id, version.revision);
		},
		edit: async (version, fields) => {
			assertDraftScope(version.id);
			await actions.editDraft(version.id, version.revision, fields.body);
		}
	}}
/>

{#snippet thread()}
	{#if live}
		{#each [runDraft(actions, live, account?.())] as local (local)}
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
