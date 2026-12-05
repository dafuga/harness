<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_kjdworaygm -->
<script module lang="ts">
	export const example = { label: 'New task' };
</script>

<script lang="ts">
	let {
		label,
		opensDialog = false,
		showOnPhone = false,
		onclick
	}: {
		label: string;
		opensDialog?: boolean;
		showOnPhone?: boolean;
		onclick?: (event: MouseEvent & { currentTarget: HTMLButtonElement }) => void;
	} = $props();
</script>

<hx-button
	class="add-button"
	type="button"
	aria-haspopup={opensDialog ? 'dialog' : undefined}
	data-show-on-phone={showOnPhone}
	{onclick}
	data-harness-component="add-button">{label}</hx-button
>

<style>
	.add-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-width: 103px;
		min-height: 36px;
		margin: 0;
		padding: 0 14px;
		border: 1px solid var(--hx-color-primary-fill);
		border-radius: 6px;
		background: var(--hx-color-primary-fill);
		color: var(--hx-color-primary-contrast);
		font-family: var(--hx-font-family-body);
		font-size: 14px;
		font-weight: 600;
		line-height: 1.5;
		white-space: nowrap;
		cursor: pointer;
	}

	:global(:root[data-theme='light']) .add-button {
		color: var(--hx-color-text);
	}

	@media (max-width: 600px) {
		.add-button[data-show-on-phone='false'] {
			display: none;
		}
	}
</style>
