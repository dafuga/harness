<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_laftdpmrbz -->
<script module lang="ts">
	export const example = {
		title: 'Scheduled tasks',
		subtitle: '6 upcoming · 5 routines',
		get actions() {
			return exampleActions;
		}
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, subtitle, actions }: { title: string; subtitle?: string; actions?: Snippet } =
		$props();
</script>

{#snippet exampleActions()}
	<hx-button type="button" class="page-header-schedule">Schedule</hx-button>
	<hx-button type="button" class="page-header-close" aria-label="Close">
		<hx-svg class="page-header-close-icon" viewBox="0 0 14 14" aria-hidden="true">
			<hx-svg-path
				d="M3 3l8 8M11 3l-8 8"
				fill="none"
				stroke="currentColor"
				stroke-width="1.6"
				stroke-linecap="round"
			/>
		</hx-svg>
	</hx-button>
{/snippet}

<hx-section data-harness-component="page-header" class="page-header">
	<hx-div class="page-header-copy">
		<hx-h2 class="page-header-title">{title}</hx-h2>
		{#if subtitle}
			<hx-p class="page-header-subtitle">{subtitle}</hx-p>
		{/if}
	</hx-div>
	{#if actions}
		<hx-div class="page-header-actions">
			{@render actions()}
		</hx-div>
	{/if}
</hx-section>

<style>
	.page-header {
		box-sizing: border-box;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		margin: 0;
		padding: 22px 24px 18px 24px;
		background: var(--hx-color-surface);
		border-bottom: 1px solid var(--hx-color-border);
		border-radius: 0;
		color: var(--hx-color-text);
	}

	.page-header-copy {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		min-width: 0;
	}

	.page-header-title {
		margin: 0;
		font-size: 18px;
		font-weight: 700;
		line-height: 25px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	.page-header-subtitle {
		margin: 4px 0 0 0;
		font-size: 13px;
		font-weight: 400;
		line-height: 18px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	.page-header-actions {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 8px;
	}

	.page-header-schedule {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 102px;
		height: 34px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 14px;
		background: var(--hx-color-primary-soft);
		border: 1px solid var(--hx-color-primary-line);
		border-radius: 8px;
		color: var(--hx-color-primary-ink);
		font-family: inherit;
		font-size: 14px;
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.page-header-close {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}

	.page-header-close-icon {
		display: block;
		width: 14px;
		height: 14px;
	}
</style>
