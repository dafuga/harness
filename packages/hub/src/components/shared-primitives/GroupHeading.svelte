<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Needs you', count: '3', actionLabel: 'Open Tasks' };
</script>

<script lang="ts">
	import TextAction from './TextAction.svelte';

	let {
		label,
		count,
		actionLabel
	}: {
		/** Group name shown at the start of the strip, such as Needs you or Blocked. */
		label: string;
		/** Count shown beside the group name, such as 3 or 4. */
		count: string;
		/** Visible text of the text action at the end of the strip, such as Open Tasks. */
		actionLabel: string;
	} = $props();
</script>

<hx-div data-harness-component="group-heading" class="group-heading">
	<hx-div class="group-heading-title">
		<hx-span class="group-heading-label">{label}</hx-span>
		<hx-span class="group-heading-count">{count}</hx-span>
	</hx-div>
	<TextAction label={actionLabel} />
</hx-div>

<style>
	.group-heading {
		/* The design strip is 41px tall with a 1px bottom border and 16px side padding. */
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		height: 41px;
		margin: 0;
		padding: 0 16px;
		border: 0;
		border-bottom: 1px solid var(--hx-color-border);
		border-radius: 0;
		background: var(--hx-color-surface);
		box-shadow: none;
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
	}

	.group-heading-title {
		display: flex;
		align-items: baseline;
		gap: 8px;
		min-width: 0;
	}

	.group-heading-label,
	.group-heading-count {
		display: inline-block;
		margin: 0;
		padding: 0;
		font-size: var(--hx-type-size-compact);
		line-height: 1.24;
		white-space: nowrap;
	}

	.group-heading-label {
		color: var(--hx-color-text);
		font-weight: var(--hx-style-weight-bold);
	}

	.group-heading-count {
		color: var(--hx-color-text-muted);
		font-weight: var(--hx-style-weight-regular);
	}
</style>
