<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_x3arzs2ycy -->
<script module lang="ts">
	export const example = { label: 'Invite someone' };
</script>

<script lang="ts">
	let {
		label,
		onActivate,
		ariaHaspopup
	}: {
		label: string;
		onActivate?: (event: MouseEvent) => void;
		ariaHaspopup?: 'dialog';
	} = $props();
</script>

<hx-button
	class="primary-action-button"
	type="button"
	data-harness-component="primary-action-button"
	onclick={onActivate}
	aria-haspopup={ariaHaspopup}
>
	<hx-svg
		class="primary-action-button-icon"
		viewBox="0 0 16 16"
		width="16"
		height="16"
		aria-hidden="true"
		focusable="false"
	>
		<hx-svg-path
			d="M8 3v10M3 8h10"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
		/>
	</hx-svg>
	<hx-span class="primary-action-button-label">{label}</hx-span>
</hx-button>

<style>
	.primary-action-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: flex-start;
		gap: var(--hx-space-8);
		width: 158px;
		height: 40px;
		min-width: 0;
		margin: 0;
		padding: 0 var(--hx-space-16);
		border: 0;
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-none);
		white-space: nowrap;
		cursor: pointer;
	}

	.primary-action-button-icon {
		flex: 0 0 auto;
		width: 16px;
		height: 16px;
	}

	.primary-action-button-label {
		display: inline-block;
		white-space: nowrap;
	}
</style>
