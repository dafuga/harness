<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Sign out' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="sign-out-button" type="button" data-harness-component="sign-out-button">
	<hx-svg class="sign-out-icon" viewBox="0 0 16 16" aria-hidden="true">
		<hx-svg-path
			d="M9.5 3H13v10H9.5M6.5 5.5 4 8l2.5 2.5M4 8h6"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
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
</style>
