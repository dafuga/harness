<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_spzjf6wujb -->
<script module lang="ts">
	export const example = { label: 'Confirm with Touch ID' };
</script>

<script lang="ts">
	let {
		label,
		method = 'touchId',
		disabled = false,
		onclick
	}: {
		label: string;
		method?: 'touchId' | 'faceId';
		disabled?: boolean;
		onclick?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-button
	class="touch-id-confirm"
	type="button"
	data-harness-component="touch-idconfirm-button"
	{disabled}
	{onclick}
>
	{#if method === 'faceId'}
		<hx-svg
			class="touch-id-icon face-icon"
			viewBox="0 0 24 24"
			aria-hidden="true"
			focusable="false"
		>
			<hx-svg-path d="M4 8V6a2 2 0 0 1 2-2h2" />
			<hx-svg-path d="M16 4h2a2 2 0 0 1 2 2v2" />
			<hx-svg-path d="M20 16v2a2 2 0 0 1-2 2h-2" />
			<hx-svg-path d="M8 20H6a2 2 0 0 1-2-2v-2" />
			<hx-svg-path d="M9 9v1" />
			<hx-svg-path d="M15 9v1" />
			<hx-svg-path d="M9 15c1.5 1.3 4.5 1.3 6 0" />
		</hx-svg>
	{:else}
		<hx-svg class="touch-id-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
			<hx-svg-path d="M12 10.5V13a3 3 0 0 0 .5 1.7" />
			<hx-svg-path d="M9 11.2A3 3 0 0 1 15 12c0 2.2-.4 4.2-1.2 6" />
			<hx-svg-path d="M6.2 12A5.8 5.8 0 0 1 12 6.2c2.4 0 4.5 1.4 5.4 3.5" />
			<hx-svg-path d="M4.2 13.4A7.8 7.8 0 0 1 12 4.2c3.2 0 6 1.9 7.2 4.7" />
			<hx-svg-path d="M7.5 19.2c.9-1.9 1.3-3.8 1.3-6.2" />
			<hx-svg-path d="M17.5 16.5c.3-1 .5-2.2.5-4.5" />
		</hx-svg>
	{/if}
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

	.touch-id-confirm:disabled {
		cursor: default;
		opacity: var(--hx-opacity-secondary);
	}

	.touch-id-icon {
		flex: none;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.face-icon {
		width: 18px;
		height: 18px;
	}

	.touch-id-label {
		display: inline-block;
		white-space: nowrap;
		color: var(--hx-color-primary-contrast);
	}
</style>
