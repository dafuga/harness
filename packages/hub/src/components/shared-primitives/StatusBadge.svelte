<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Needs you' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-span data-harness-component="status-badge" class="status-badge">{label}</hx-span>

<style>
	.status-badge {
		/* The design pill is 75px wide at its smallest and 20px tall; longer labels widen it. */
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 75px;
		width: auto;
		height: 20px;
		margin: 0;
		padding: var(--hx-space-3) var(--hx-space-8);
		border: 0;
		border-radius: var(--hx-radius-xsmall);
		background: var(--hx-color-error-soft);
		box-shadow: none;
		color: var(--hx-color-error-ink);
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-tab-label);
		font-weight: var(--hx-style-weight-bold);
		line-height: 1.4;
		white-space: nowrap;
	}
</style>
