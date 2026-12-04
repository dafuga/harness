<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	/** Example data that reproduces the design crop: the accessible name is Send. */
	export const example = { label: 'Send' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="send-icon-button" type="button" aria-label={label}>
	<hx-svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
		<hx-svg-path
			d="M3 8h9M8.5 4.5L12 8l-3.5 3.5"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			stroke-linejoin="round"
		></hx-svg-path>
	</hx-svg>
</hx-button>

<style>
	.send-icon-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 9px;
		background: var(--hx-gold);
		color: var(--hx-color-primary-contrast);
		cursor: pointer;
	}

	.send-icon-button svg {
		display: block;
		width: 16px;
		height: 16px;
	}
</style>
