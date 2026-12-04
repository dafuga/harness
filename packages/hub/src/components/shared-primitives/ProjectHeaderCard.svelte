<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_otd5px67ye -->
<script module lang="ts">
	export const example = {
		name: 'Harness',
		openText: '8 open',
		attentionText: '1 needs you'
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';
	import AttentionBadge from './AttentionBadge.svelte';

	let {
		name,
		openText,
		attentionText
	}: {
		name: string;
		openText: string;
		attentionText: string;
	} = $props();
</script>

<hx-div class="project-header-card" data-harness-component="project-header-card">
	<CardFrame appearance="card">
		<hx-div class="project-header-body">
			<hx-span class="project-header-name">{name}</hx-span>
			<hx-span class="project-header-count">{openText}</hx-span>
			<hx-div class="project-header-badge">
				<AttentionBadge text={attentionText} />
			</hx-div>
		</hx-div>
	</CardFrame>
</hx-div>

<style>
	/* The design draws no surface: the frame keeps its box and content, but paints nothing. */
	.project-header-card {
		box-sizing: border-box;
		width: 148px;
		height: 86px;
		margin: 0;
		padding: 0;
	}

	.project-header-card :global(.card-frame) {
		box-sizing: border-box;
		width: 148px;
		height: 86px;
		gap: 0;
		padding: 0;
		background: transparent;
		border: 0;
		border-radius: 0;
	}

	.project-header-body {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		width: 114px;
		height: 71px;
		margin: 9px 0 0 8px;
		min-width: 0;
	}

	.project-header-name {
		display: block;
		width: 114px;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text);
		font-size: 15px;
		font-weight: 600;
		line-height: 18px;
		white-space: nowrap;
	}

	.project-header-count {
		display: block;
		margin: 4px 0 0;
		padding: 0;
		color: var(--hx-color-text-muted);
		font-size: 13px;
		font-weight: 400;
		line-height: 16px;
		white-space: nowrap;
	}

	.project-header-badge {
		display: block;
		margin-top: 11px;
	}
</style>
