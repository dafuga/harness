<!-- @harness-uid u_yxxr7gaw5u -->
<script module lang="ts">
	export const example = { label: 'New reminder' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: (event: MouseEvent) => void } = $props();
</script>

<button type="button" class="new-reminder-button" {onclick}>{label}</button>

<style>
	.new-reminder-button {
		min-height: 44px;
		padding: var(--hx-space-8) var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		white-space: nowrap;
		cursor: pointer;
	}
</style>
