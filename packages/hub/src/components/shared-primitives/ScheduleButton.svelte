<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_geep662i2j -->
<script module lang="ts">
	export const example = { label: 'Schedule' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: () => void } = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (The atom renders a native button.) -->
<hx-button class="schedule-button" type="button" {onclick} data-harness-component="schedule-button"
	>{label}</hx-button
>

<style>
	.schedule-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 102px;
		height: 34px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 14px;
		background: var(--hx-color-primary-soft);
		border: 1px solid var(--hx-color-primary-line);
		border-radius: 8px;
		color: var(--hx-color-primary-ink);
		font-size: 14px;
		font-family: inherit;
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1;
		white-space: nowrap;
	}
	@media (max-width: 600px) {
		.schedule-button {
			width: auto;
			height: var(--hx-space-44);
			border: 0;
			border-radius: var(--hx-radius-large);
			background: var(--hx-color-primary-fill);
			color: var(--hx-color-on-accent);
		}
	}
</style>
