<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_virlkwdnp4 -->
<script module lang="ts">
	export const example = {
		statusLine: 'Delta · started 14:05',
		badge: 'Needs you',
		title: 'Ship the Delta importer'
	};
</script>

<script lang="ts">
	import StatusChip from '../shared-primitives/StatusChip.svelte';

	let { statusLine, badge, title }: { statusLine: string; badge: string; title: string } = $props();
</script>

<hx-section class="task-header" data-harness-component="hub-task-detail-task-header">
	<hx-div class="status-line">
		<StatusChip text={badge} />
		<hx-span class="status-text">{statusLine}</hx-span>
	</hx-div>
	<hx-h1 class="task-title">{title}</hx-h1>
	<hx-svg
		class="close-icon"
		width="16"
		height="16"
		viewBox="0 0 14 14"
		stroke="currentColor"
		stroke-width="1.8"
		fill="none"
		aria-hidden="true"
	>
		<hx-svg-path d="M3 3l8 8M11 3l-8 8" />
	</hx-svg>
</hx-section>

<style>
	.task-header {
		position: relative;
		box-sizing: border-box;
		display: block;
		margin: 0;
		padding: 16px 24px 14px 24px;
		border: 0;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text-dialog);
	}

	.status-line {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		padding: 0;
	}

	.status-text {
		display: inline-block;
		margin: 0;
		padding: 0;
		font-size: 12px;
		font-weight: 400;
		line-height: 15px;
		letter-spacing: var(--hx-style-tracking-normal);
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	.task-title {
		box-sizing: border-box;
		margin: 8px 0 0 0;
		padding: 0;
		font-size: 18px;
		font-weight: 700;
		line-height: 26px;
		letter-spacing: var(--hx-style-tracking-normal);
		color: var(--hx-color-text-dialog);
		white-space: nowrap;
	}

	.close-icon {
		position: absolute;
		top: 17px;
		right: 13px;
		display: block;
		box-sizing: border-box;
		width: 16px;
		height: 16px;
		margin: 0;
		padding: 0;
		color: currentColor;
	}

	@media (max-width: 600px) {
		.task-header {
			padding: 9px 24px 14px 52px;
		}

		.task-title {
			width: fit-content;
			margin-top: 4px;
			line-height: 19px;
		}

		.close-icon {
			display: none;
		}
	}
</style>
