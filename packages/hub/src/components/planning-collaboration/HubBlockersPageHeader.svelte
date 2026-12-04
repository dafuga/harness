<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_cd7ebehrw4 -->
<script module lang="ts">
	export const example = {
		eyebrow: 'Blockers',
		title: '8 blockers',
		summary: '3 need you · 2 wait on another item · duplicates merged'
	};
</script>

<script lang="ts">
	let { eyebrow, title, summary }: { eyebrow: string; title: string; summary: string } = $props();
</script>

<hx-header class="top" data-harness-component="hub-blockers-page-header">
	<hx-p class="eyebrow">{eyebrow}</hx-p>
	<hx-h1 class="title">{title}</hx-h1>
	<hx-p class="summary">{summary}</hx-p>
</hx-header>

<style>
	.top {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 0;
		box-sizing: border-box;
	}

	.eyebrow,
	.title,
	.summary {
		margin: 0;
		padding: 0;
		font-family: var(--hx-font-family-body);
		font-style: normal;
		font-stretch: normal;
		letter-spacing: normal;
		text-transform: none;
		text-indent: 0;
		text-align: left;
		white-space: nowrap;
	}

	.eyebrow {
		font-size: 12px;
		line-height: 16px;
		font-weight: 600;
		color: var(--hx-color-text-muted);
	}

	.title {
		font-size: 28px;
		line-height: 34px;
		font-weight: 700;
		color: var(--hx-color-text);
	}

	.summary {
		font-size: 14px;
		line-height: 20px;
		font-weight: 400;
		color: var(--hx-color-chip-grey-text);
	}

	@media (max-width: 600px) {
		.top {
			gap: 4px;
			padding: 16px 16px 14px;
			border-bottom: 1px solid var(--hx-color-border);
		}

		.summary {
			font-size: 13px;
			line-height: 18px;
			color: var(--hx-color-text-muted);
			white-space: normal;
		}
	}
</style>
