<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_d4hltdft2p -->
<script module lang="ts">
	export const example = {
		label: 'New task'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="add-button" type="button" data-harness-component="add-button">{label}</hx-button>

<style>
	.add-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 91px;
		height: 40px;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		background: var(--hx-color-control);
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
	}
</style>
