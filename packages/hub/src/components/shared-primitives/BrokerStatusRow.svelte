<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_gzfv7awv5z -->
<script module lang="ts">
	/** Example data that reproduces the approved design crop. */
	export const example = { name: 'Atlas-Mac', status: 'Online, checked 12s ago' };
</script>

<script lang="ts">
	import BrokerStatusBadge from './BrokerStatusBadge.svelte';

	let { name, status }: { name: string; status: string } = $props();
</script>

<hx-div class="broker-status-row" data-harness-component="broker-status-row">
	<hx-span class="broker-status-name">{name}</hx-span>
	<BrokerStatusBadge text={status} />
</hx-div>

<style>
	.broker-status-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		box-sizing: border-box;
		min-height: 46px;
		padding: 12px 16px;
		border: 0;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}

	.broker-status-name {
		display: block;
		min-width: 0;
		font-size: 13px;
		font-weight: 700;
		line-height: 21px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}
</style>
