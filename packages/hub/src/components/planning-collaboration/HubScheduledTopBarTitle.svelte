<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		title: 'Scheduled tasks',
		summary: '6 upcoming · 5 routines'
	};
</script>

<script lang="ts">
	let { title, summary }: { title: string; summary: string } = $props();
</script>

<hx-section class="top-bar-title" data-harness-component="hub-scheduled-top-bar-title">
	<hx-h2 class="title">{title}</hx-h2>
	<hx-p class="summary">{summary}</hx-p>
</hx-section>

<style>
	.top-bar-title {
		margin: 0;
		padding: 0;
	}

	.title {
		margin: 0;
		padding: 0;
		color: var(--hx-color-text);
		font-size: 22px;
		font-weight: 700;
		letter-spacing: -0.01em;
		line-height: 1.3;
		white-space: nowrap;
	}

	.summary {
		margin: var(--hx-space-4) 0 0;
		padding: 0;
		color: var(--hx-color-text-muted);
		font-size: 14px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 1.4;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.top-bar-title {
			padding: var(--hx-space-24) var(--hx-space-16) 0;
		}

		.title {
			letter-spacing: normal;
			line-height: 28px;
		}

		.summary {
			margin-top: 0;
			font-size: 13px;
			line-height: 18px;
		}
	}
</style>
