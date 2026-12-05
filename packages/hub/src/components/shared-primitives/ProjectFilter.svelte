<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_3ycfqcmbgk -->
<script module lang="ts">
	export const example = {
		label: 'All projects'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-span data-harness-component="project-filter" class="project-filter">
	<hx-span class="project-filter-label">{label}</hx-span>
	<hx-svg class="project-filter-icon" viewBox="0 0 16 16" aria-hidden="true">
		<hx-svg-path
			d="M6 3.5 10.5 8 6 12.5"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</hx-svg>
</hx-span>

<style>
	.project-filter {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: 9px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--hx-color-info-ink);
	}

	.project-filter-label {
		display: inline-block;
		margin: 0;
		padding: 0;
		font-size: 14px;
		font-weight: 400;
		line-height: 18px;
		white-space: nowrap;
		color: var(--hx-color-info-ink);
	}

	.project-filter-icon {
		display: block;
		flex: 0 0 auto;
		width: 16px;
		height: 16px;
		margin: 0;
		padding: 0;
		color: var(--hx-color-info-ink);
	}
</style>
