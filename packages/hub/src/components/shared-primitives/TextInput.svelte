<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pnfd3eekmj -->
<script module lang="ts">
	export const example = {};
	export const examples = {
		VaultRequestReviewDialog: { label: 'One-time code', variant: 'vault-approval' as const }
	};
</script>

<script lang="ts">
	let {
		value = $bindable(''),
		maxlength,
		required,
		label,
		variant
	}: {
		value?: string;
		maxlength?: number;
		required?: boolean;
		label?: string;
		variant?: 'vault-approval';
	} = $props();
</script>

<hx-input-text
	class="text-input"
	bind:value
	{maxlength}
	{required}
	aria-label={label}
	data-variant={variant}
	data-harness-component="text-input"
/>

<style>
	.text-input {
		box-sizing: border-box;
		width: 100%;
		max-width: 470px;
		height: 42px;
		margin: 0;
		padding: 0px 12px 0px 12px;
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		font: inherit;
	}
	.text-input[data-variant='vault-approval'] {
		max-width: 630px;
		height: 44px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border-strong);
	}
</style>
