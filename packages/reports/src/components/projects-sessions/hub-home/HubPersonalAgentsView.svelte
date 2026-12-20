<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9agview01 -->
<!-- @harness-uid u_nrnvkk6bdm -->
<script lang="ts">
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import '$reports/lib/styles/hub-home/personal-agents.css';
	import '$reports/lib/styles/hub-home/personal-workspace.css';
	import { filterByScope } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import HubAddChannelDialog from './HubAddChannelDialog.svelte';
	import HubAddToolDialog from './HubAddToolDialog.svelte';
	import AgentsPage from './AgentsPage.svelte';
	import type { HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { hubDockRequest } from './hubDockRequest.svelte';
	import { homeCosChat } from './hubHomeChatContext.svelte';
	import { chiefId } from './hubHomeAgentCards';
	import HubAgentDetailPage from './HubAgentDetailPage.svelte';
	import HubNewAgentDialog from './HubNewAgentDialog.svelte';
	import { defaultChannelOptions } from './hubPersonalWorkspace';
	import type { PersonalWorkspaceActions } from './hubPersonalWorkspace.types';
	import type { PersonalAgentDetail, PersonalAgentSummary } from './personalAgents.types';

	let {
		maps,
		agents,
		live = null,
		openWork,
		canAdd = true,
		scope,
		selectedDetail = null,
		onOpenChat,
		onSelectDetail,
		onClearDetail,
		actions
	}: {
		agents: readonly PersonalAgentSummary[];
		maps?: ReadonlyMap<string, MapSummary>;
		live?: HomeAgent[] | null;
		openWork?: (id: string) => void;
		canAdd?: boolean;
		scope: HubScope;
		selectedDetail?: PersonalAgentDetail | null;
		onOpenChat: (agentId: string, trigger?: HTMLElement) => void;
		onSelectDetail: (agentId: string) => void;
		onClearDetail: () => void;
		actions: PersonalWorkspaceActions;
	} = $props();

	let showNew = $state(false);
	let showAddTool = $state(false);
	let showAddChannel = $state(false);

	const visible = $derived(filterByScope(agents, scope, (agent) => agent.area));
	const cos = homeCosChat();
	function work(id: string) {
		return live?.some((agent) => agent.id === id);
	}
	function detail(id: string) {
		if (work(id) && openWork) openWork(id);
		else onSelectDetail(id);
	}
	function chat(id: string, trigger: HTMLElement) {
		if (!work(id)) onOpenChat(id, trigger);
		else if (id === chiefId && cos) cos.open(trigger);
		else if (hubDockRequest.available) hubDockRequest.open(id);
		else onOpenChat(id, trigger);
	}
	const availableChannels = $derived(
		defaultChannelOptions((selectedDetail?.channels ?? []).map((ch) => ch.title))
	);
</script>

{#if selectedDetail}
	<HubAgentDetailPage
		agent={selectedDetail}
		onBack={onClearDetail}
		onOpenChat={(id) => onOpenChat(id)}
		onAddTool={() => (showAddTool = true)}
		onAddChannel={() => (showAddChannel = true)}
		onRemoveChannel={(channelId) => actions.removeChannel(selectedDetail.id, channelId)}
	/>
	<HubAddToolDialog
		open={showAddTool}
		agentName={selectedDetail.name}
		followedSummary={selectedDetail.follows.map((p) => p.name).join(', ') || selectedDetail.name}
		existingTools={selectedDetail.tools.map((tool) => tool.kind)}
		onSubmit={async (input) => {
			await actions.addTool(selectedDetail.id, input);
			showAddTool = false;
		}}
		onClose={() => (showAddTool = false)}
	/>
	<HubAddChannelDialog
		open={showAddChannel}
		agentName={selectedDetail.name}
		{availableChannels}
		onSubmit={async (input) => {
			await actions.addChannel(selectedDetail.id, input);
			showAddChannel = false;
		}}
		onClose={() => (showAddChannel = false)}
	/>
{:else}
	<hx-section class="hp-section" aria-label="Agents" data-harness-component="personal-agents-view">
		{#if hubDockRequest.available}
			<hx-button
				type="button"
				class="hp-secondary-btn"
				aria-haspopup="dialog"
				onclick={(event) => hubDockRequest.openList(event.currentTarget)}
				>Agent conversations</hx-button
			>
		{/if}
		<AgentsPage
			{maps}
			agents={visible}
			{live}
			open={detail}
			{chat}
			add={canAdd ? () => (showNew = true) : undefined}
		/>
	</hx-section>
	<HubNewAgentDialog
		open={showNew}
		defaultArea={scope === 'work' ? 'work' : 'personal'}
		onSubmit={async (input) => {
			await actions.createAgent(input);
			showNew = false;
		}}
		onClose={() => (showNew = false)}
	/>
{/if}
