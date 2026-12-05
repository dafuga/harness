<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		name: 'Daniel Fugere',
		statusText: 'Signed in with Google'
	};
</script>

<script lang="ts">
	let { name, statusText }: { name: string; statusText: string } = $props();
</script>

<hx-div class="signed-in-status-badge" role="status">
	<hx-span class="signed-in-status-badge-name">{name}</hx-span>
	<hx-span class="signed-in-status-badge-dot" aria-hidden="true"></hx-span>
	<hx-span class="signed-in-status-badge-status">{statusText}</hx-span>
</hx-div>

<style>
	.signed-in-status-badge {
		display: flex;
		align-items: center;
		gap: 4px;
		box-sizing: border-box;
		width: 254px;
		height: 20px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		font-size: 14px;
		line-height: 18px;
		white-space: nowrap;
	}

	.signed-in-status-badge-name {
		flex: 0 0 auto;
		margin: 0;
		padding: 0;
		font-weight: 600;
		color: var(--hx-color-text);
	}

	.signed-in-status-badge-dot {
		flex: 0 0 auto;
		display: block;
		width: 8px;
		height: 8px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: radial-gradient(circle, var(--hx-color-chip-grey-text) 0 2px, transparent 2px);
	}

	.signed-in-status-badge-status {
		flex: 0 0 auto;
		margin: 0;
		padding: 0;
		font-weight: 400;
		color: var(--hx-color-chip-grey-text);
	}
</style>
