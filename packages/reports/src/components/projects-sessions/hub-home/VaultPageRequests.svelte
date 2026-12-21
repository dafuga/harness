<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';
	import type { VaultProjectedRow } from './VaultPage.types';

	let {
		selectedTab,
		pendingRows,
		historyRows,
		visibleRows,
		canLaunch,
		onSelectTab,
		onOpen
	}: {
		selectedTab: 'pending' | 'history';
		pendingRows: readonly VaultProjectedRow[];
		historyRows: readonly VaultProjectedRow[];
		visibleRows: readonly VaultProjectedRow[];
		canLaunch: boolean;
		onSelectTab: (tab: 'pending' | 'history') => void;
		onOpen?: () => void;
	} = $props();
</script>

{#if pendingRows.length === 0 && historyRows.length === 0}
	<EmptyMessage
		kind="empty"
		title="No requests"
		text="No pending requests waiting on your iPhone."
	/>
{:else}
	<ListGroup title="Waiting for you">
		{#if !(historyRows.length === 0 && selectedTab === 'pending')}
			<hx-div class="vp-tabs" role="tablist" aria-label="Vault request views">
				<hx-button
					type="button"
					role="tab"
					aria-selected={selectedTab === 'pending'}
					data-tab="pending"
					onclick={() => onSelectTab('pending')}>Pending ({pendingRows.length})</hx-button
				>
				<hx-button
					type="button"
					role="tab"
					aria-selected={selectedTab === 'history'}
					data-tab="history"
					onclick={() => onSelectTab('history')}>History ({historyRows.length})</hx-button
				>
			</hx-div>
		{/if}
		<hx-div
			role={historyRows.length === 0 && selectedTab === 'pending' ? undefined : 'tabpanel'}
			aria-label={selectedTab === 'pending' ? 'Pending requests' : 'Request history'}
		>
			{#each visibleRows as row (row.key)}
				<ListRow
					title={row.task}
					quietLine={[row.agent, row.time, row.outcome].filter(Boolean).join(' · ')}
					dotColor={row.status === 'Pending on iPhone'
						? 'warn'
						: row.status === 'Approved'
							? 'ok'
							: undefined}
					buttons={canLaunch && row.status === 'Pending on iPhone'
						? [{ label: historyRows.length > 0 ? row.actionLabel : row.actionLabel === 'Review on iPhone' ? 'Review' : row.actionLabel }]
						: []}
					buttonTapped={canLaunch ? () => onOpen?.() : undefined}
				/>
			{:else}
				<EmptyMessage
					kind="empty"
					title="No requests"
					text={selectedTab === 'pending'
						? 'No pending requests waiting on your iPhone.'
						: 'No completed Vault requests yet.'}
				/>
			{/each}
		</hx-div>
	</ListGroup>
{/if}
