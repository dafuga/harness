<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { VaultProjectedRow } from './VaultPage.types';

	let {
		row,
		canLaunch,
		onClose,
		onOpen,
		onRefuse
	}: {
		row: VaultProjectedRow;
		canLaunch: boolean;
		onClose: () => void;
		onOpen?: () => void;
		onRefuse?: (id: string) => void;
	} = $props();
</script>

<hx-aside class="vp-detail-panel" aria-label="Vault request details">
	<hx-div class="vp-detail-head">
		<hx-span class="vp-detail-eyebrow">Vault request</hx-span>
		<hx-button type="button" class="vp-detail-close" aria-label="Close request details" onclick={onClose}
			>×</hx-button
		>
	</hx-div>
	<hx-div class="vp-detail-meta">
		<hx-span class="vp-pill vp-pill-warn">Waiting</hx-span>
		{#if row.time}<hx-span class="vp-req-time">Open {row.time}</hx-span>{/if}
	</hx-div>
	<hx-h3 class="vp-detail-title">{row.title}</hx-h3>
	<hx-div class="vp-detail-card">
		{#if row.site}<hx-div class="vp-kv"><hx-span>Website</hx-span><hx-strong>{row.site}</hx-strong></hx-div>{/if}
		<hx-div class="vp-kv"><hx-span>Task</hx-span><hx-strong>{row.task}</hx-strong></hx-div>
		{#if row.agent}<hx-div class="vp-kv"><hx-span>Asked by</hx-span><hx-strong>{row.agent}</hx-strong></hx-div>{/if}
		{#if row.computer}<hx-div class="vp-kv"><hx-span>Computer</hx-span><hx-strong>{row.computer}</hx-strong></hx-div>{/if}
		{#if row.time}<hx-div class="vp-kv"><hx-span>Open</hx-span><hx-strong>Open {row.time}</hx-strong></hx-div>{/if}
	</hx-div>
	<hx-div class="vp-detail-card">
		<hx-div class="vp-detail-approve-head">
			<hx-strong>Approve on your iPhone</hx-strong>
			<hx-span class="vp-pill vp-pill-warn">Waiting</hx-span>
		</hx-div>
		<hx-p class="vp-note"
			>Requests are approved with Face ID on your iPhone. The browser never sees a password or card
			number.</hx-p
		>
		<hx-div class="vp-detail-actions">
			{#if canLaunch}<hx-button type="button" class="vp-open" onclick={onOpen}>Open on iPhone</hx-button>{/if}
			{#if onRefuse}<hx-button type="button" class="vp-btn-refuse" onclick={() => onRefuse(row.key)}
					>Refuse</hx-button
				>{/if}
		</hx-div>
	</hx-div>
</hx-aside>
