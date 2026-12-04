<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	/** Example props that reproduce the design crop: the "Needs you" task-header badge. */
	export const example = {
		label: 'Needs you'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-span class="hub-status-badge" data-harness-component="hub-task-detail-status-badge"
	>{label}</hx-span
>

<style>
	.hub-status-badge {
		display: inline-block;
		box-sizing: border-box;
		padding: var(--hx-space-2) var(--hx-space-9);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-chip-need);
		color: var(--hx-color-error-ink);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-semibold);
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.hub-status-badge {
			display: none;
		}
	}
</style>
