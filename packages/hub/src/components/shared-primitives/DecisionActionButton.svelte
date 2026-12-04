<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Approve Sat 09:00' };
</script>

<script lang="ts">
	let {
		label,
		onActivate,
		variant = 'primary'
	}: {
		label: string;
		onActivate?: () => void;
		variant?: 'primary' | 'secondary';
	} = $props();
</script>

<hx-button
	type="button"
	class={variant === 'secondary'
		? 'decision-action-button decision-action-button-secondary'
		: 'decision-action-button'}
	onclick={() => onActivate?.()}
>
	<hx-span class="decision-action-button-label">{label}</hx-span>
</hx-button>

<style>
	.decision-action-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 36px;
		min-width: 0;
		margin: 0;
		padding: 0 16px;
		border: 1px solid var(--hx-gold);
		border-radius: 9px;
		background: var(--hx-gold);
		color: var(--hx-color-primary-contrast);
		font-family: var(--hx-font-family-body);
		font-size: 13px;
		font-style: normal;
		font-weight: 600;
		letter-spacing: normal;
		line-height: 1;
		text-shadow: none;
		text-transform: none;
		white-space: nowrap;
		-webkit-font-smoothing: antialiased;
		cursor: pointer;
	}

	/* Secondary: the ask-toned neutral fill with the shared card edge; the primary shape is unchanged. */
	.decision-action-button-secondary {
		background: var(--hx-color-ask);
		border-color: var(--hx-color-surface-card-line);
		color: var(--hx-color-text);
	}

	.decision-action-button-label {
		display: inline-block;
		font: inherit;
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
	}

	@media (pointer: coarse) {
		.decision-action-button {
			min-height: 44px;
			height: auto;
		}
	}
</style>
