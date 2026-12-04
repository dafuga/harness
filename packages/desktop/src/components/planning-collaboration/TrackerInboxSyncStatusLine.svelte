<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		syncedText: 'Synced 3 min ago'
	};
</script>

<script lang="ts">
	let { syncedText }: { syncedText: string } = $props();
</script>

<hx-section data-harness-component="tracker-inbox-sync-status-line" class="sync-status-line">
	<hx-span class="sync-status-line__text">{syncedText}</hx-span>
</hx-section>

<style>
	.sync-status-line {
		display: block;
		margin: 0;
		padding: 0;
		background: transparent;
		border: 0;
		border-radius: 0;
		box-shadow: none;
	}

	.sync-status-line__text {
		display: block;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-muted);
		font-size: 13px;
		font-weight: 400;
		line-height: 19px;
		white-space: nowrap;
	}
</style>
