<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	import ListGroup from './ListGroup.svelte';
	import type { VaultProjectedRow } from './VaultPage.types';

	let {
		pendingRows,
		selectedKey = null,
		canLaunch,
		onSelectRow,
		onOpen
	}: {
		pendingRows: readonly VaultProjectedRow[];
		selectedKey?: string | null;
		canLaunch: boolean;
		onSelectRow?: (row: VaultProjectedRow) => void;
		onOpen?: () => void;
	} = $props();

	function handleOpen(row: VaultProjectedRow) {
		if (onSelectRow) onSelectRow(row);
		else if (canLaunch) onOpen?.();
	}
</script>

{#if pendingRows.length === 0}
	<EmptyMessage
		kind="empty"
		title="No requests"
		text="No pending requests waiting on your iPhone."
	/>
{:else}
	<ListGroup title="Waiting for you">
		{#each pendingRows as row (row.key)}
			<hx-div
				class={'vp-req-row' + (selectedKey === row.key ? ' is-selected' : '')}
				data-request-key={row.key}
			>
				<hx-span class="dot warn" aria-hidden="true"></hx-span>
				<hx-div class="vp-req-main">
					<hx-strong class="vp-req-title">{row.title}</hx-strong>
					<hx-span class="vp-req-sub">
						{[row.site, row.task !== row.title ? row.task : '', row.agent]
							.filter(Boolean)
							.join(' · ')}
					</hx-span>
					<hx-div class="vp-req-meta">
						{#if row.time}<hx-span class="vp-req-time">Open {row.time}</hx-span>{/if}
						<hx-span class="vp-pill vp-pill-muted">Approve on iPhone</hx-span>
					</hx-div>
				</hx-div>
				{#if onSelectRow || canLaunch}
					<hx-div class="vp-req-actions">
						<hx-button
							type="button"
							class={'vp-btn-open' + (selectedKey === row.key ? ' is-primary' : '')}
							onclick={() => handleOpen(row)}
						>
							{onSelectRow ? 'Open' : row.actionLabel}
						</hx-button>
					</hx-div>
				{/if}
			</hx-div>
		{/each}
	</ListGroup>
{/if}
