<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Sign out' };
</script>

<script lang="ts">
	let {
		label,
		variant = 'compact',
		disabled = false,
		onclick
	}: {
		label: string;
		variant?: 'compact' | 'wide';
		disabled?: boolean;
		onclick?: (event: MouseEvent) => void;
	} = $props();

	const wide = $derived(variant === 'wide');
</script>

<hx-button
	class={wide ? 'sign-out-button sign-out-wide' : 'sign-out-button'}
	type="button"
	data-harness-component="sign-out-button"
	{disabled}
	{onclick}
>
	<hx-svg
		class="sign-out-icon"
		viewBox={wide ? '0 0 24 24' : '0 0 16 16'}
		fill="none"
		stroke="currentColor"
		stroke-width={wide ? 2 : 1.5}
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		{#if wide}
			<hx-svg-path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
		{:else}
			<hx-svg-path d="M9.5 3H13v10H9.5M6.5 5.5 4 8l2.5 2.5M4 8h6" />
		{/if}
	</hx-svg>
	<hx-span class="sign-out-label">{label}</hx-span>
</hx-button>

<style>
	.sign-out-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		width: 104px;
		min-width: 0;
		height: 34px;
		margin: 0;
		padding: 0 14px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-indirect);
		border-radius: 8px;
		color: var(--hx-color-text);
		font-family: inherit;
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.sign-out-icon {
		display: block;
		width: 16px;
		height: 16px;
		flex: 0 0 16px;
	}

	.sign-out-label {
		white-space: nowrap;
	}

	.sign-out-wide {
		justify-content: center;
		gap: 8px;
		width: 100%;
		height: auto;
		min-height: 48px;
		padding: 12px 16px;
		border-color: var(--hx-color-border-strong);
		border-radius: 12px;
		font-size: 16px;
		line-height: 22px;
	}

	.sign-out-wide .sign-out-icon {
		width: 20px;
		height: 20px;
		flex: 0 0 20px;
	}

	.sign-out-button:disabled {
		cursor: default;
		opacity: 0.6;
	}
</style>
