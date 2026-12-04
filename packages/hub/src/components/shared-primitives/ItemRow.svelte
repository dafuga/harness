<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		title: 'Approve the Atlas release candidate',
		meta: 'Atlas · asked 40 min ago',
		status: 'Needs you',
		tone: 'error'
	};
</script>

<script lang="ts">
	import StatusBadge from './StatusBadge.svelte';

	let {
		title,
		meta,
		status,
		tone = 'error'
	}: {
		/** Row title line, such as Approve the Atlas release candidate. */
		title: string;
		/** Muted meta line, such as Atlas · asked 40 min ago. */
		meta: string;
		/** Status badge text, such as Needs you. */
		status: string;
		/** Badge colour variant; defaults to the crop's error tone. */
		tone?: 'default' | 'error' | 'warning' | 'primary' | 'success' | 'info';
	} = $props();
</script>

<hx-div data-harness-component="item-row" class="item-row">
	<hx-div class="item-row-text">
		<hx-span class="item-row-title">{title}</hx-span>
		<hx-span class="item-row-meta">{meta}</hx-span>
	</hx-div>
	<StatusBadge label={status} {tone} />
</hx-div>

<style>
	.item-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 64px;
		margin: 0;
		padding: 0 16px;
	}

	.item-row-text {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.item-row-title,
	.item-row-meta {
		display: block;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.item-row-title {
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 400;
		line-height: 18px;
	}

	.item-row-meta {
		color: var(--hx-color-text-muted);
		font-size: 11px;
		font-weight: 400;
		line-height: 16px;
	}
</style>
