<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_bbuvarkhaq -->
<script lang="ts">
	import type { PageHeaderProps } from './PageHeader.types';

	let {
		title,
		project,
		issueId,
		status
	}: Pick<PageHeaderProps, 'title' | 'project' | 'issueId' | 'status'> = $props();
</script>

<hx-h1 class="page-header-title">{title}</hx-h1>
{#if project || issueId || status}
	<hx-div class="tracker-inbox-meta">
		{#if project}
			<hx-span class="tracker-inbox-project">{project}</hx-span>
		{/if}
		{#if project && issueId}
			<hx-span class="tracker-inbox-dot">·</hx-span>
		{/if}
		{#if issueId}
			<hx-span class="tracker-inbox-issue">{issueId}</hx-span>
		{/if}
		{#if status && (project || issueId)}
			<hx-span class="tracker-inbox-dot">·</hx-span>
		{/if}
		{#if status}
			<hx-span class="tracker-inbox-chip">{status}</hx-span>
		{/if}
	</hx-div>
{/if}

<style>
	:global {
		[data-harness-component='page-header'].page-header[data-variant='tracker-inbox-detail-dialog'] {
			align-items: flex-start;
			padding: var(--hx-space-24) var(--hx-space-28) var(--hx-space-18);
			border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
			border-radius: 0;
			background: var(--hx-color-surface);
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='tracker-inbox-detail-dialog']
			.page-header-title {
			margin: 0;
			font-size: calc(var(--hx-type-size-xl) * 1.1);
			font-weight: var(--hx-style-weight-bold);
			line-height: 1.45;
			letter-spacing: -0.01em;
			color: var(--hx-color-text-dialog);
		}
		[data-harness-component='page-header'].page-header[data-variant='tracker-inbox-detail-dialog']
			.tracker-inbox-meta {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--hx-space-8);
			margin-top: var(--hx-space-8);
			font-size: var(--hx-type-size-compact);
			font-weight: 400;
			line-height: 1.45;
			color: var(--hx-color-text-muted);
		}
		[data-harness-component='page-header'].page-header[data-variant='tracker-inbox-detail-dialog']
			.tracker-inbox-issue {
			font-size: calc(var(--hx-type-size-compact) * 0.96);
		}
		[data-harness-component='page-header'].page-header[data-variant='tracker-inbox-detail-dialog']
			.tracker-inbox-chip {
			display: inline-flex;
			align-items: center;
			box-sizing: border-box;
			height: var(--hx-space-20);
			padding: 0 var(--hx-space-8);
			border-radius: var(--hx-radius-pill);
			background: var(--hx-color-chip-rec);
			color: var(--hx-color-warning-ink);
			font-size: calc(var(--hx-type-size-compact) * 0.88);
			font-weight: var(--hx-style-weight-bold);
			line-height: 1.45;
			letter-spacing: normal;
			white-space: nowrap;
		}
		@media (max-width: 600px) {
			[data-harness-component='page-header'].page-header[data-variant='tracker-inbox-detail-dialog'] {
				padding: var(--hx-space-18) var(--hx-space-16) var(--hx-space-14);
			}
			[data-harness-component='page-header'].page-header[data-variant='tracker-inbox-detail-dialog']
				.page-header-title {
				line-height: 1.25;
			}
			[data-harness-component='page-header'].page-header[data-variant='tracker-inbox-detail-dialog']
				.tracker-inbox-meta {
				gap: var(--hx-space-6);
				line-height: 1.3;
			}
			[data-harness-component='page-header'].page-header[data-variant='tracker-inbox-detail-dialog']
				.tracker-inbox-chip {
				font-size: calc(var(--hx-type-size-compact) * 0.92);
				font-weight: var(--hx-style-weight-semibold);
				line-height: 1.3;
			}
		}
	}
</style>
