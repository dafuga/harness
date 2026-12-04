<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Search tasks' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-div class="search-input" role="search" data-harness-component="search-input">
	<hx-svg
		class="search-input-icon"
		viewBox="0 0 16 16"
		width="16"
		height="16"
		fill="none"
		stroke="currentColor"
		stroke-width="1.6"
		aria-hidden="true"
	>
		<hx-svg-circle cx="7" cy="7" r="4.5" />
		<hx-svg-path d="M10.5 10.5 14 14" stroke-linecap="round" />
	</hx-svg>
	<hx-span class="search-input-text">{label}</hx-span>
</hx-div>

<style>
	.search-input {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 8px;
		width: 220px;
		height: 36px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 12px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 6px;
		color: var(--hx-color-text-muted);
		font-family: inherit;
		font-size: 13px;
		font-weight: 400;
		line-height: 1;
	}
	.search-input-icon {
		flex: 0 0 auto;
		width: 16px;
		height: 16px;
	}
	.search-input-text {
		display: block;
		overflow: hidden;
		min-width: 0;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
</style>
