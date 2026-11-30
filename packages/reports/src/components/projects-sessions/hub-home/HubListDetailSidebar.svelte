<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_hldetailsdbr1 -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-lists-card.css';
	import '../../../lib/styles/hub-home/personal-lists-dialogs.css';
	import { computeListProgress } from '$reports/lib/projects-sessions/hub-home/hubLists';
	import type {
		HubList,
		HubListAgentOption
	} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
	import {
		agentInitials,
		allowedAgents,
		availableAgents,
		formatDueLine,
		nextAgentIds
	} from './hubListDetailHelpers';

	/** The right-hand column: progress, Tracking (Show on Home, Due, Reminder) and Agents. */
	let {
		list,
		agents,
		nowMs,
		offline = false,
		onToggleHome,
		onOpenDueDialog,
		onUpdateAgents
	}: {
		list: HubList;
		agents: readonly HubListAgentOption[];
		nowMs: number;
		offline?: boolean;
		onToggleHome: (showOnHome: boolean) => Promise<void> | void;
		onOpenDueDialog: () => void;
		onUpdateAgents: (agentIds: string[]) => Promise<void> | void;
	} = $props();

	let addingAgent = $state(false);

	const progress = $derived(computeListProgress(list));
	const mine = $derived(allowedAgents(agents, list.allowedAgentIds));
	const open = $derived(availableAgents(agents, list.allowedAgentIds));
	const overdue = $derived(
		list.due !== null && Date.parse(list.due.dueAt) <= nowMs && progress.remaining > 0
	);

	function removeAgent(agentId: string): void {
		void onUpdateAgents(nextAgentIds(list.allowedAgentIds, agentId, false));
	}

	function addAgent(agentId: string): void {
		addingAgent = false;
		void onUpdateAgents(nextAgentIds(list.allowedAgentIds, agentId, true));
	}
</script>

<hx-aside class="hd-side" aria-label="List details">
	<hx-section class="hd-card" aria-labelledby="hd-progress-title">
		<hx-h2 class="hd-card-title" id="hd-progress-title">Progress</hx-h2>
		{#if progress.allDone && progress.total > 0}
			<hx-p class="hd-alldone">Everything on this list is done.</hx-p>
		{/if}
		<hx-p class="hd-progress-label">{progress.label}</hx-p>
		<hx-span class="hl-bar" aria-hidden="true">
			<hx-span class="hl-bar-fill" style={`width: ${progress.percent}%`}></hx-span>
		</hx-span>
		<hx-small class="hd-muted">{progress.remaining} left · {list.lastChangeText}</hx-small>
	</hx-section>

	<hx-section class="hd-card" aria-labelledby="hd-tracking-title">
		<hx-h2 class="hd-card-title" id="hd-tracking-title">Tracking</hx-h2>
		<hx-div class="pl-row">
			<hx-span class="pl-label" id="hd-home-label">Show on Home</hx-span>
			<hx-button
				role="switch"
				class="pl-switch"
				aria-labelledby="hd-home-label"
				aria-checked={list.showOnHome}
				disabled={offline}
				onclick={() => void onToggleHome(!list.showOnHome)}
			></hx-button>
		</hx-div>
		<hx-div class="pl-row">
			<hx-span class="pl-label">Due</hx-span>
			<hx-span class="hd-value" data-overdue={overdue ? 'true' : undefined}>
				{formatDueLine(list.due?.dueAt)}
			</hx-span>
		</hx-div>
		<hx-small class="hd-muted">On Reminders and the calendar</hx-small>
		{#if list.due && list.due.reminder !== 'none'}
			<hx-div class="pl-row">
				<hx-span class="pl-label">Reminder</hx-span>
				<hx-span class="hd-value">{formatDueLine(list.due.reminderAt)}</hx-span>
			</hx-div>
			<hx-small class="hd-muted">In Hub and on iPhone</hx-small>
		{/if}
		<hx-button class="hd-link" disabled={offline} onclick={() => onOpenDueDialog()}>
			Change the date
		</hx-button>
	</hx-section>

	<hx-section class="hd-card" aria-labelledby="hd-agents-title">
		<hx-h2 class="hd-card-title" id="hd-agents-title">Agents that can add cards</hx-h2>
		<hx-ul class="hd-chips">
			{#each mine as agent (agent.id)}
				<hx-li class="hd-chip">
					<hx-span class="hd-avatar" aria-hidden="true">{agentInitials(agent.name)}</hx-span>
					<hx-span>{agent.name}</hx-span>
					<hx-button
						class="hd-chip-x"
						aria-label={`Remove ${agent.name}`}
						disabled={offline}
						onclick={() => removeAgent(agent.id)}>×</hx-button
					>
				</hx-li>
			{/each}
		</hx-ul>
		{#if open.length > 0 && !offline}
			{#if addingAgent}
				<hx-div class="hd-agent-pick">
					{#each open as agent (agent.id)}
						<hx-button class="hd-link" onclick={() => addAgent(agent.id)}>{agent.name}</hx-button>
					{/each}
				</hx-div>
			{:else}
				<hx-button class="hd-link" onclick={() => (addingAgent = true)}>Add an agent</hx-button>
			{/if}
		{/if}
		<hx-small class="hd-muted">
			They add items and tick the ones they finish. Only you rename, reorder or delete.
		</hx-small>
	</hx-section>
</hx-aside>

<style>
	.hd-side,
	.hd-card {
		display: grid;
		gap: var(--hx-space-12);
	}
	.hd-card {
		padding: var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface);
	}
	.hd-card-title,
	.hd-card p,
	.hd-progress-label {
		margin: 0;
	}
	.hd-progress-label {
		font-size: var(--hx-type-size-lg);
		font-weight: var(--hx-style-weight-semibold);
	}
	.hd-muted {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
	}
	.hd-alldone {
		margin: 0;
		color: var(--hx-color-primary);
	}
	.hd-value {
		font-size: var(--hx-type-size-sm);
		text-align: right;
	}
	.hd-value[data-overdue='true'] {
		color: var(--hx-color-error);
	}
	.hd-link {
		justify-self: start;
		min-height: var(--hx-space-44);
		border: 0;
		background: transparent;
		color: var(--hx-color-primary);
		font-size: var(--hx-type-size-sm);
		cursor: pointer;
	}
	.hd-chips,
	.hd-agent-pick {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-8);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.hd-chip {
		display: inline-flex;
		gap: var(--hx-space-6);
		align-items: center;
		padding: var(--hx-space-4) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		font-size: var(--hx-type-size-xs);
	}
	.hd-avatar {
		display: inline-grid;
		place-items: center;
		width: var(--hx-space-24);
		height: var(--hx-space-24);
		border-radius: var(--hx-radius-round);
		background: var(--hx-color-primary-soft);
		font-size: var(--hx-type-size-2xs);
	}
	.hd-chip-x {
		min-height: var(--hx-space-44);
		background: transparent;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-md);
	}
	@media (max-width: 560px) {
		.hd-side {
			display: none;
		}
	}
</style>
