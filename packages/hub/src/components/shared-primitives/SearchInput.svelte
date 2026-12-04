<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_354bfdfvso -->
<script module lang="ts">
	export const example = { label: 'Search tasks' };
</script>

<script lang="ts">
	let { label, value = $bindable('') }: { label: string; value?: string } = $props();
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
	<hx-input
		type="search"
		class="search-input-field"
		placeholder={label}
		aria-label={label}
		bind:value
	/>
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
	.search-input:focus-within {
		outline: var(--hx-border-thick) solid var(--hx-color-tertiary);
		outline-offset: var(--hx-border-thin);
	}
	.search-input-icon {
		flex: 0 0 auto;
		width: 16px;
		height: 16px;
	}
	.search-input-field {
		flex: 1 1 auto;
		box-sizing: border-box;
		display: block;
		width: 100%;
		min-width: 0;
		height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		line-height: inherit;
		outline: none;
	}
	.search-input-field::placeholder {
		color: inherit;
		opacity: 1;
	}
	.search-input-field::-webkit-search-cancel-button {
		-webkit-appearance: none;
		appearance: none;
	}
</style>
