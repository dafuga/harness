<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Confirm with Touch ID' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: (event: MouseEvent) => void } = $props();
</script>

<hx-button
	class="touch-id-confirm"
	type="button"
	data-harness-component="touch-idconfirm-button"
	{onclick}
>
	<hx-svg class="touch-id-icon" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
		<hx-svg-path d="M52 44L52 52L52 61L54 69L58 77" />
		<hx-svg-path
			d="M17 72L14 63L12 53L12 44L14 34L17 25L23 17L30 10L38 5L47 1L56 0L66 2L75 5L83 10L90 17L95 25"
		/>
		<hx-svg-path d="M5 53L5 63L8 72L12 81L17 88L25 95L33 100" />
		<hx-svg-path d="M33 50L35 41L41 34L49 31L58 32L66 38L70 46L70 55L71 64L73 73L77 81" />
		<hx-svg-path d="M83 56L83 66L84 75L86 85L89 94" />
	</hx-svg>
	<hx-span class="touch-id-label">{label}</hx-span>
</hx-button>

<style>
	.touch-id-confirm {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 209px;
		height: 40px;
		min-width: 0;
		margin: 0;
		padding: 0 16px;
		border: 1px solid var(--hx-gold);
		border-radius: 8px;
		background: var(--hx-gold);
		color: var(--hx-color-primary-contrast);
		font: inherit;
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.touch-id-icon {
		flex: none;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 9;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.touch-id-label {
		display: inline-block;
		white-space: nowrap;
		color: var(--hx-color-primary-contrast);
	}
</style>
