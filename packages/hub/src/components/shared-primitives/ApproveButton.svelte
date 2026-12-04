<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Approve with Touch ID',
		disabled: true,
		onApprove: () => {}
	};
</script>

<script lang="ts">
	let { label, disabled, onApprove }: { label: string; disabled: boolean; onApprove: () => void } =
		$props();
</script>

<hx-button
	type="button"
	class="approve-button"
	class:approve-button-disabled={disabled}
	data-harness-component="approve-button"
	aria-disabled={disabled}
	onclick={() => {
		if (!disabled) onApprove();
	}}
>
	<hx-svg class="approve-button-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
		<hx-svg-path
			d="M5 12l5 5 9-10"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</hx-svg>
	<hx-span class="approve-button-label">{label}</hx-span>
</hx-button>

<style>
	.approve-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		box-sizing: border-box;
		width: 100%;
		max-width: 541px;
		min-width: 0;
		height: 44px;
		margin: 0;
		padding: 0px 20px 0px 20px;
		border: 1px solid var(--hx-color-primary-line-strong);
		border-radius: 8px;
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-text);
		font-size: 14px;
		font-weight: 700;
		line-height: 1;
		cursor: pointer;
	}

	.approve-button-disabled {
		opacity: 0.67;
		cursor: default;
	}

	.approve-button-icon {
		display: block;
		flex: 0 0 16px;
		width: 16px;
		height: 16px;
	}

	.approve-button-label {
		display: inline-block;
		white-space: nowrap;
	}
</style>
