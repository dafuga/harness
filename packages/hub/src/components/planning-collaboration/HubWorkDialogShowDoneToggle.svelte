<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jmbc373weu -->
<script module lang="ts">
	export const example = { text: 'Show done' };
</script>

<script lang="ts">
	import DoneFilterToggle from '../shared-primitives/DoneFilterToggle.svelte';

	let { text }: { text: string } = $props();
</script>

<hx-div class="show-done-toggle" data-harness-component="hub-work-dialog-show-done-toggle">
	<hx-button class="show-done-toggle-control" type="button">
		<DoneFilterToggle {text} />
	</hx-button>
</hx-div>

<style>
	.show-done-toggle {
		display: inline-flex;
		align-items: center;
	}

	/* The button makes the toggle reachable by name; it adds no box of its own. */
	.show-done-toggle-control {
		display: inline-flex;
		align-items: center;
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		min-width: 0;
		min-height: 0;
		cursor: pointer;
	}

	/* Phone artboard draws this toggle as a 136x44 button. */
	@media (max-width: 600px) {
		.show-done-toggle :global(.done-filter-toggle) {
			width: 136px;
			height: 44px;
		}
	}
</style>
