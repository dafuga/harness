<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Invite someone' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="primary-action-button" type="button">
	<hx-svg
		class="primary-action-button-icon"
		viewBox="0 0 16 16"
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
		gap: 8px;
		width: 158px;
		min-width: 0;
		height: 40px;
		margin: 0;
		padding: 0px 16px 0px 16px;
		border: none;
		border-radius: 8px;
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-text);
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.primary-action-button-icon {
		display: block;
		flex: 0 0 16px;
		width: 16px;
		height: 16px;
	}

	.primary-action-button-label {
		display: inline-block;
		white-space: nowrap;
	}
</style>
