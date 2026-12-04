<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Discuss' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="discuss-button">
	<hx-svg class="discuss-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
		<hx-svg-path
			d="M3 4h10v6H7l-3 2.5V10H3z"
			stroke="currentColor"
			stroke-width="1.5"
			fill="none"
			stroke-linejoin="round"
		/>
	</hx-svg>
	<hx-span class="discuss-label">{label}</hx-span>
</hx-button>

<style>
	.discuss-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--hx-space-6);
		width: 124px;
		height: 32px;
		min-width: 0;
		margin: 0;
		padding: 0 var(--hx-space-10);
		border: 1px solid var(--hx-color-info-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.discuss-icon {
		flex: none;
		display: block;
		width: 16px;
		height: 16px;
		color: var(--hx-color-text);
	}

	.discuss-label {
		white-space: nowrap;
	}
</style>
