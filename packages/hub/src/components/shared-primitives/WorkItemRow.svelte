<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_2rkypvs644 -->
<script module lang="ts">
	export const example = {
		title: 'Nudge real-call tests on staging',
		meta: 'Nudge · Grok Bot · In progress',
		due: 'in 25m'
	};
</script>

<script lang="ts">
	import DueTimeBadge from './DueTimeBadge.svelte';

	let { title, meta, due }: { title: string; meta: string; due: string } = $props();
</script>

<hx-div data-harness-component="work-item-row" class="work-item-row">
	<hx-div class="work-item-row-text">
		<hx-span class="work-item-row-title">{title}</hx-span>
		<hx-span class="work-item-row-meta">{meta}</hx-span>
	</hx-div>
	<DueTimeBadge text={due} />
</hx-div>

<style>
	.work-item-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		box-sizing: border-box;
		width: 100%;
		max-width: 636px;
		height: 52px;
		margin: 0;
		padding: 10px 14px 10px 14px;
		border: 0;
		border-top: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface-card);
	}

	.work-item-row-text {
		display: flex;
		flex-direction: column;
		justify-content: center;
		box-sizing: border-box;
		min-width: 168px;
		max-width: 288px;
		height: 31px;
		margin: 0;
		padding: 0;
		gap: 2px;
		overflow: visible;
	}

	.work-item-row-title,
	.work-item-row-meta {
		display: block;
		box-sizing: border-box;
		width: auto;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		white-space: nowrap;
	}

	.work-item-row-title {
		color: var(--hx-color-text-dialog);
		font-size: 13px;
		font-weight: 700;
		line-height: 16px;
	}

	.work-item-row-meta {
		color: var(--hx-color-text-muted);
		font-size: 11px;
		font-weight: 400;
		line-height: 13px;
	}
</style>
