<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		title: 'Nudge real-call tests on staging',
		subtitle: 'Nudge · Grok Bot · In progress',
		due: 'in 25m'
	};
</script>

<script lang="ts">
	let { title, subtitle, due }: { title: string; subtitle: string; due: string } = $props();
</script>

<hx-div class="work-item-row" data-harness-component="work-item-list-row">
	<hx-div class="work-item-row-text">
		<hx-div class="work-item-row-title">{title}</hx-div>
		<hx-div class="work-item-row-subtitle">{subtitle}</hx-div>
	</hx-div>
	<hx-span class="work-item-row-due">{due}</hx-span>
</hx-div>

<style>
	.work-item-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		max-width: 636px;
		height: 54px;
		padding: 10px 14px;
		border-top: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface-card);
	}

	.work-item-row-text {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		align-items: flex-start;
		gap: 3px;
		min-width: 0;
	}

	.work-item-row-title,
	.work-item-row-subtitle {
		white-space: nowrap;
		letter-spacing: normal;
		line-height: normal;
	}

	.work-item-row-title {
		font-size: 13px;
		font-weight: 600;
		color: var(--hx-color-text-dialog);
	}

	.work-item-row-subtitle {
		font-size: 11px;
		font-weight: 400;
		color: var(--hx-color-text-muted);
	}

	.work-item-row-due {
		flex: none;
		padding: 3px 9px;
		border-radius: 999px;
		white-space: nowrap;
		font-size: 11px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: normal;
		background: var(--hx-color-warning-surface);
		color: var(--hx-color-primary-ink);
	}
</style>
