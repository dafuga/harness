<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9agview01 -->
<!-- @harness-uid u_nrnvkk6bdm -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/personal-agents.css';
	import '$reports/lib/styles/hub-home/personal-workspace.css';
	import { filterByScope } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import HubAddChannelDialog from './HubAddChannelDialog.svelte';
	import HubAddToolDialog from './HubAddToolDialog.svelte';
	import HubAgentCard from './HubAgentCard.svelte';
	import HubAgentDetailPage from './HubAgentDetailPage.svelte';
	import HubNewAgentDialog from './HubNewAgentDialog.svelte';
	import { defaultChannelOptions } from './hubPersonalWorkspace';
	import type { PersonalWorkspaceActions } from './hubPersonalWorkspace.types';
	import type { PersonalAgentDetail, PersonalAgentSummary } from './personalAgents.types';

	let {
		agents,
		scope,
		selectedDetail = null,
		onOpenChat,
		onSelectDetail,
		onClearDetail,
		actions
	}: {
		agents: readonly PersonalAgentSummary[];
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
	const needsCount = $derived(visible.filter((a) => a.status.tone === 'needs').length);
	const workingCount = $derived(visible.filter((a) => a.status.tone === 'working').length);
	const summary = $derived(
		`${visible.length} agents · ${needsCount} need you · ${workingCount} working`
	);
	const availableChannels = $derived(
		defaultChannelOptions((selectedDetail?.channels ?? []).map((ch) => ch.title))
	);
</script>

{#if selectedDetail}
	<HubAgentDetailPage
		agent={selectedDetail}
		onBack={onClearDetail}
		onOpenChat={(id) => onOpenChat(id)}
		onAddTool={actions.addTool ? () => (showAddTool = true) : undefined}
		onAddChannel={actions.addChannel ? () => (showAddChannel = true) : undefined}
		onRemoveChannel={actions.removeChannel
			? (channelId) => actions.removeChannel!(selectedDetail.id, channelId)
			: undefined}
	/>
	{#if actions.addTool}
		<HubAddToolDialog
			open={showAddTool}
			agentName={selectedDetail.name}
			followedSummary={selectedDetail.follows.map((p) => p.name).join(', ') || selectedDetail.name}
			existingTools={selectedDetail.tools.map((tool) => tool.kind)}
			onSubmit={async (input) => {
				await actions.addTool?.(selectedDetail.id, input);
				showAddTool = false;
			}}
			onClose={() => (showAddTool = false)}
		/>
	{/if}
	{#if actions.addChannel}
		<HubAddChannelDialog
			open={showAddChannel}
			agentName={selectedDetail.name}
			{availableChannels}
			onSubmit={async (input) => {
				await actions.addChannel?.(selectedDetail.id, input);
				showAddChannel = false;
			}}
			onClose={() => (showAddChannel = false)}
		/>
	{/if}
{:else}
	<hx-section class="hp-section" aria-label="Agents" data-harness-component="personal-agents-view">
		<hx-div class="hp-section-head">
			<hx-span class="hp-section-meta" role="status">{summary}</hx-span>
			{#if actions.createAgent}
				<hx-button
					type="button"
					class="hp-primary-btn"
					aria-haspopup="dialog"
					onclick={() => (showNew = true)}>Add agent</hx-button
				>
			{/if}
		</hx-div>
		<hx-ul class="hp-agent-grid" aria-label="Agents list">
			{#each visible as agent (agent.id)}
				<hx-div class="hp-agent-item">
					<HubAgentCard
						{agent}
						{scope}
						onOpenChat={(id, trigger) => onOpenChat(id, trigger)}
						onOpenDetail={onSelectDetail}
					/>
				</hx-div>
			{/each}
		</hx-ul>
	</hx-section>
	{#if actions.createAgent}
		<HubNewAgentDialog
			open={showNew}
			defaultArea={scope === 'work' ? 'work' : 'personal'}
			onSubmit={async (input) => {
				await actions.createAgent?.(input);
				showNew = false;
			}}
			onClose={() => (showNew = false)}
		/>
	{/if}
{/if}
