<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_4wjoymihwi -->
<script module lang="ts">
	export const example = { label: 'Not now' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: () => void } = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (The atom renders a native button.) -->
<hx-button type="button" class="not-now-button" {onclick} data-harness-component="not-now-button">
	{label}
</hx-button>

<style>
	.not-now-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 90px;
		min-width: 0;
		height: 39px;
		min-height: 0;
		margin: 0;
		padding: 10px 16px;
		color: var(--hx-color-text);
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 10px;
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
