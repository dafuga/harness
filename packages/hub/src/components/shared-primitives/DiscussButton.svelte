<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hlptf76wzj -->
<script module lang="ts">
	export const example = { label: 'Discuss' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: () => void } = $props();
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (The atom renders a native button.) -->
<hx-button class="discuss-button" type="button" {onclick} data-harness-component="discuss-button"
	><hx-svg class="discuss-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
		<hx-svg-path
			d="M3 4h10v6H7l-3 2.5V10H3z"
			stroke="currentColor"
			stroke-width="1.5"
			fill="none"
			stroke-linejoin="round"
		></hx-svg-path>
	</hx-svg>{label}</hx-button
>

<style>
	.discuss-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--hx-space-6);
		width: 124px;
		height: var(--hx-space-32);
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 var(--hx-space-10);
		border: var(--hx-border-thin) solid var(--hx-color-info-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		white-space: nowrap;
		cursor: pointer;
	}

	.discuss-icon {
		flex: none;
		display: block;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
	}
</style>
