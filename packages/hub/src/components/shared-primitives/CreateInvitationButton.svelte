<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Create invitation' };
</script>

<script lang="ts">
	let {
		label,
		onclick,
		disabled = false,
		type = 'button'
	}: {
		label: string;
		onclick?: (event: MouseEvent) => void;
		disabled?: boolean;
		type?: 'button' | 'submit';
	} = $props();
</script>

<hx-button {type} {disabled} {onclick} class="create-invitation-button">{label}</hx-button>

<style>
	button.create-invitation-button {
		box-sizing: border-box;
		width: 147px;
		height: 40px;
		min-width: 0;
		margin: 0;
		padding: 0 18px;
		border: none;
		border-radius: 8px;
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-text-muted);
		font-size: 14px;
		font-weight: 600;
		line-height: 40px;
		white-space: nowrap;
		text-align: center;
		cursor: pointer;
	}
</style>
