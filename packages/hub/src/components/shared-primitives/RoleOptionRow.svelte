<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		text: 'Comment · read and leave comments',
		showIcon: true
	};
</script>

<script lang="ts">
	let { text, showIcon }: { text: string; showIcon: boolean } = $props();
</script>

<hx-div class="role-option-row" data-harness-component="role-option-row">
	<hx-span class="role-option-row-text">{text}</hx-span>
	{#if showIcon}
		<hx-svg
			class="role-option-row-icon"
			viewBox="0 0 24 24"
			width="16"
			height="16"
			aria-hidden="true"
			focusable="false"
		>
			<hx-svg-path
				d="M5 12.5l4.5 4.5L19 7.5"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"
			></hx-svg-path>
		</hx-svg>
	{/if}
</hx-div>

<style>
	.role-option-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 460px;
		height: 40px;
		margin: 0;
		padding: 0 10px;
		border: 0;
		border-radius: 6px;
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-dialog);
	}

	.role-option-row-text {
		display: block;
		min-width: 0;
		overflow: visible;
		font-size: 14px;
		font-weight: 600;
		line-height: 20px;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
	}

	.role-option-row-icon {
		flex: 0 0 16px;
		display: block;
		width: 16px;
		height: 16px;
		min-width: 16px;
		padding: 0;
		margin: 0;
		color: currentColor;
	}
</style>
