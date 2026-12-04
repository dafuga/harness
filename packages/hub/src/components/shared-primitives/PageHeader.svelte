<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		title: 'Scheduled tasks',
		summary: '6 upcoming · 5 routines',
		scheduleLabel: 'Schedule',
		closeLabel: 'Close'
	};
</script>

<script lang="ts">
	let {
		title,
		summary,
		scheduleLabel,
		closeLabel
	}: { title: string; summary: string; scheduleLabel: string; closeLabel: string } = $props();
</script>

<hx-section class="page-header" data-harness-component="page-header">
	<hx-div class="page-header-title">
		<hx-h2 class="page-header-heading">{title}</hx-h2>
		<hx-span class="page-header-summary">{summary}</hx-span>
	</hx-div>
	<hx-div class="page-header-actions">
		<hx-button class="page-header-schedule" type="button">{scheduleLabel}</hx-button>
		<hx-button class="page-header-close" type="button" aria-label={closeLabel}>
			<hx-svg class="page-header-icon" viewBox="0 0 14 14" aria-hidden="true">
				<hx-svg-path
					d="M3 3l8 8M11 3l-8 8"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
					stroke-linecap="round"
				/>
			</hx-svg>
		</hx-button>
	</hx-div>
</hx-section>

<style>
	.page-header {
		box-sizing: border-box;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		max-width: 519px;
		margin: 0;
		padding: 22px 24px 18px;
		border-bottom: 1px solid var(--hx-color-border);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}

	.page-header-title {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.page-header-heading {
		margin: 0;
		font-size: 18px;
		font-weight: 650;
		line-height: 26px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	.page-header-summary {
		display: block;
		margin-top: 3px;
		font-size: 13px;
		font-weight: 400;
		line-height: 19px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	.page-header-actions {
		display: flex;
		flex-shrink: 0;
		align-items: flex-start;
		gap: 8px;
	}

	.page-header-schedule {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 102px;
		height: 34px;
		min-width: 102px;
		margin: 0;
		padding: 0 14px;
		border: 1px solid var(--hx-color-primary-line);
		border-radius: 8px;
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
		font-family: inherit;
		font-size: 14px;
		font-weight: 600;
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
		min-width: 34px;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}

	.page-header-icon {
		display: block;
		width: 14px;
		height: 14px;
	}

	@media (max-width: 600px) {
		.page-header {
			padding: 18px 16px 14px;
		}

		.page-header-schedule {
			height: 44px;
		}

		.page-header-close {
			width: 44px;
			height: 44px;
			min-width: 44px;
		}
	}
</style>
