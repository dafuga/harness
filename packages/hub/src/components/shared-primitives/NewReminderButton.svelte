<script module lang="ts">
	export const example = {
		label: 'New reminder'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<button type="button" class="new-reminder-button">{label}</button>

<style>
	.new-reminder-button {
		min-height: 44px;
		padding: var(--hx-space-control) var(--hx-space-inline);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-inline);
		line-height: 1.2;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
