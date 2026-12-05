<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_s7eakxcass -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { scopedCount } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type { HubDashboardWorkspace, HubDashboardTile } from './hubPagesShell.types';
	import HubHomeQuota from './HubHomeQuota.svelte';
	import HubHomeUsage from './HubHomeUsage.svelte';
	import HubReplyDetail from './HubReplyDetail.svelte';
	import HubReplyListCard from './HubReplyListCard.svelte';

	let {
		scope,
		tiles,
		computers,
		quota,
		lists,
		workspace
	}: {
		scope: HubScope;
		tiles: HubDashboardTile[];
		computers?: Snippet;
		quota?: Snippet;
		lists?: Snippet;
		workspace?: HubDashboardWorkspace;
	} = $props();

	let replyId = $state<string | null>(null);
	const openPair = $derived(workspace?.pairs.find((pair) => pair.task.id === replyId) ?? null);
	const waiting = $derived(
		(workspace?.pairs ?? []).filter(
			(pair) => (scope === 'both' || pair.area === scope) && pair.draft.status === 'draft'
		)
	);
</script>

<hx-div class="hs-dashboard" data-scope={scope}>
	<hx-ul class="hs-tiles" aria-label="Summary">
		{#each tiles as tile (tile.id)}
			<hx-li class="hs-tile" data-tile={tile.id}>
				<hx-span class="hs-tile-label">{tile.label}</hx-span>
				<hx-span class="hs-tile-count">{scopedCount(tile, scope)}</hx-span>
			</hx-li>
		{/each}
	</hx-ul>
	<hx-section class="hs-dashboard-section" aria-label="Computers">
		{#if workspace}
			{#if waiting.length}
				<hx-section class="hp-section" aria-label="Needs you">
					<hx-div class="hp-section-head">
						<hx-h2 class="hp-section-title">Needs you</hx-h2>
						<hx-button type="button" class="hp-secondary-btn" onclick={workspace.onOpenTasks}
							>Open Tasks</hx-button
						>
					</hx-div>
					<hx-ul class="hp-reply-list" aria-label="Needs you items">
						{#each waiting as pair (pair.task.id)}
							<HubReplyListCard
								task={pair.task}
								draft={pair.draft}
								{scope}
								open={(task) => (replyId = task.id)}
								send={(version) => workspace.actions.sendDraft(version.id, version.revision)}
							/>
						{/each}
					</hx-ul>
				</hx-section>
			{/if}
		{/if}
		{@render computers?.()}
		{#if workspace}
			<hx-p class="hp-section-meta">
				{workspace.view.linkedComputers
					? `${workspace.view.linkedComputers} linked computer${workspace.view.linkedComputers === 1 ? '' : 's'} shared across Work and Personal.`
					: 'Computers are shared across Work and Personal.'}
			</hx-p>
		{/if}
	</hx-section>
	{#if lists}
		<hx-section class="hs-dashboard-section" aria-label="Lists">
			{@render lists()}
		</hx-section>
	{/if}
	<hx-section class="hs-dashboard-section" aria-label="Quota">
		{@render quota?.()}
		{#if workspace?.view.quotaUsage}<HubHomeUsage view={workspace.view} />{/if}
		{#if workspace?.view.quota?.length}
			<HubHomeQuota
				quota={workspace.view.quota}
				now={workspace.view.now}
				connected={workspace.view.quotaConnected}
				reload={() => {}}
			/>
		{/if}
	</hx-section>
</hx-div>

{#if workspace && openPair}
	<hx-div class="hp-reply-drawer" role="dialog" aria-label="Reply task detail">
		<hx-div class="hp-reply-drawer-sheet">
			<HubReplyDetail
				task={openPair.task}
				draft={openPair.draft}
				{scope}
				onEdit={(version, body) => workspace.actions.editDraft(version.id, version.revision, body)}
				onSend={(version) => workspace.actions.sendDraft(version.id, version.revision)}
				onDiscard={(version) => workspace.actions.discardDraft(version.id, version.revision)}
				onOpenChat={(agentId) => {
					replyId = null;
					workspace.onOpenChat(agentId);
				}}
				onClose={() => (replyId = null)}
			/>
		</hx-div>
	</hx-div>
{/if}
