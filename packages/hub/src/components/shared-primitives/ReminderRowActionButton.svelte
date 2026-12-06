<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Mark done' };

	export const examples = {
		HubRemindersPage: { label: 'Mark done', size: 'compact' as const }
	};
</script>

<script lang="ts">
	let { label, size = 'default' }: { label: string; size?: 'default' | 'compact' } = $props();
</script>

<hx-button
	type="button"
	class="reminder-row-action-button"
	class:compact={size === 'compact'}
	aria-label={label}
>
	<hx-span class="reminder-row-action-button-tile">
		<hx-svg
			class="reminder-row-action-button-icon"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
			focusable="false"
		>
			<hx-svg-path d="M5 12l5 5 9-10"></hx-svg-path>
		</hx-svg>
	</hx-span>
</hx-button>

<style>
	.reminder-row-action-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		width: 48px;
		height: 48px;
		min-width: 48px;
		min-height: 48px;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}

	.reminder-row-action-button-tile {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		border: 1px solid var(--hx-color-chip-grey-text);
		border-radius: 999px;
		background: transparent;
	}

	.reminder-row-action-button-icon {
		display: block;
		width: 16px;
		height: 16px;
		margin: 0;
		padding: 0;
		color: var(--hx-color-chip-grey-text);
	}

	.reminder-row-action-button.compact {
		width: 44px;
		height: 45px;
		min-width: 44px;
		min-height: 45px;
		color: var(--hx-color-chip-grey-text);
	}
</style>
