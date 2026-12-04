<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Deny' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: () => void } = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (The atom renders a native button.) -->
<hx-button class="deny-button" type="button" {onclick} data-harness-component="deny-button"
	>{label}</hx-button
>

<style>
	.deny-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 77px;
		height: 44px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 20px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-error-line);
		border-radius: 8px;
		color: var(--hx-color-error-ink);
		font-size: 14px;
		font-family: inherit;
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1;
		white-space: nowrap;
	}
</style>
