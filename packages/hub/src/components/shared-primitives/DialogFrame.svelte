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
	import type { Snippet } from 'svelte';
	import PageHeader from './PageHeader.svelte';

	let {
		title,
		summary,
		scheduleLabel,
		closeLabel,
		children
	}: {
		title: string;
		summary: string;
		scheduleLabel: string;
		closeLabel: string;
		children?: Snippet;
	} = $props();
</script>

<hx-section class="dialog-frame" data-harness-component="dialog-frame">
	<hx-div class="dialog-frame-grab" aria-hidden="true"></hx-div>
	<PageHeader {title} {summary} {scheduleLabel} {closeLabel} />
	<hx-div class="dialog-frame-body">
		{@render children?.()}
	</hx-div>
</hx-section>

<style>
	.dialog-frame {
		box-sizing: border-box;
		position: relative;
		display: flex;
		flex-direction: column;
		width: 520px;
		max-width: 100%;
		height: 960px;
		margin: 0;
		padding: 0;
		border-left: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		overflow: hidden;
	}

	.dialog-frame-grab {
		display: none;
	}

	.dialog-frame-body {
		box-sizing: border-box;
		display: block;
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		overflow: auto;
	}

	@media (max-width: 600px) {
		.dialog-frame {
			width: 100%;
			height: auto;
			min-height: 100vh;
			border-left: 0;
		}

		.dialog-frame-grab {
			display: block;
			position: absolute;
			top: 8px;
			left: 50%;
			width: 36px;
			height: 4px;
			margin-left: -18px;
			border-radius: 2px;
			background: var(--hx-color-border-strong);
		}

		.dialog-frame-body {
			flex: 1 1 auto;
		}
	}
</style>
