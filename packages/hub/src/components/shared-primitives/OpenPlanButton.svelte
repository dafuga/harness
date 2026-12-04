<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Open plan' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: () => void } = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (The atom renders a native button.) -->
<hx-button
	class="open-plan-button"
	type="button"
	{onclick}
	data-harness-component="open-plan-button"
	><hx-svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
		<hx-svg-path
			d="M6 4h6v6M12 4L4 12"
			stroke="currentColor"
			stroke-width="1.6"
			fill="none"
			stroke-linecap="round"
			stroke-linejoin="round"
		></hx-svg-path>
	</hx-svg>{label}</hx-button
>

<style>
	.open-plan-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--hx-space-4);
		width: 124px;
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 var(--hx-space-10);
		background: var(--hx-color-background);
		border: 1px solid var(--hx-color-info-line);
		border-radius: var(--hx-radius-small);
		color: var(--hx-color-text);
		font-size: 12px;
		font-family: inherit;
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
	.open-plan-button :global(svg) {
		width: var(--hx-space-16);
		height: var(--hx-space-16);
		flex: none;
	}
</style>
