<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { name: 'Daniel Fugere', status: 'Signed in with Google' };
</script>

<script lang="ts">
	let { name, status }: { name: string; status: string } = $props();
</script>

<hx-div class="signed-in-status-badge" data-harness-component="signed-in-status-badge">
	<hx-span class="signed-in-name">{name}</hx-span>
	<hx-span class="signed-in-dot" aria-hidden="true"></hx-span>
	<hx-span class="signed-in-status">{status}</hx-span>
</hx-div>

<style>
	.signed-in-status-badge {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 6px;
		width: 254px;
		height: 20px;
		margin: 0;
		padding: 0;
		background: none;
		border: 0;
		border-radius: 0;
		font-family: inherit;
		font-size: 14px;
		line-height: 20px;
		white-space: nowrap;
	}

	.signed-in-name {
		display: block;
		flex: 0 0 auto;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text);
		font-size: 14px;
		font-weight: 600;
		line-height: 20px;
		white-space: nowrap;
	}

	.signed-in-dot {
		display: block;
		box-sizing: border-box;
		flex: 0 0 8px;
		width: 8px;
		height: 8px;
		margin: 0;
		padding: 0;
		background: var(--hx-color-chip-grey-text);
		border: 0;
		border-radius: 50%;
	}

	.signed-in-status {
		display: block;
		flex: 0 0 auto;
		margin: 0;
		padding: 0;
		color: var(--hx-color-chip-grey-text);
		font-size: 14px;
		font-weight: 400;
		line-height: 20px;
		white-space: nowrap;
	}
</style>
