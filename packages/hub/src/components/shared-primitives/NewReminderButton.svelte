<script module lang="ts">
	export const example = {
		label: 'New reminder'
	};
</script>

<script lang="ts">
	let {
		label
	}: {
		label: string;
	} = $props();
</script>

<button type="button" class="new-reminder-button">{label}</button>

<style>
	.new-reminder-button {
		padding: var(--hx-space-8) var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1.2;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
