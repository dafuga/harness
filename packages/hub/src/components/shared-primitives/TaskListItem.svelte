<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_l7a4xtjv2d -->
<script module lang="ts">
	export const example = {
		title: 'Ship the Delta importer',
		stateLabel: 'Needs you',
		project: 'Delta',
		askLabel: 'A subsession asks:',
		question: '14 rows on staging have no customer. Skip them or stop the import?',
		subsessionsLabel: '4 subsessions'
	};
</script>

<script lang="ts">
	import Card from '$shared/explorer-ui/explorer-kit/Card.svelte';

	let {
		title,
		stateLabel,
		project,
		askLabel,
		question,
		subsessionsLabel
	}: {
		title: string;
		stateLabel: string;
		project: string;
		askLabel: string;
		question: string;
		subsessionsLabel: string;
	} = $props();
</script>

<Card>
	<hx-div class="task-list-item" data-harness-component="task-list-item">
		<hx-h2 class="task-title">{title}</hx-h2>
		<hx-div class="task-meta">
			<hx-span class="task-state">{stateLabel}</hx-span>
			<hx-span class="task-project">{project}</hx-span>
		</hx-div>
		<hx-div class="task-question">
			<hx-span class="task-ask">{askLabel}</hx-span>
			<hx-span class="task-question-text">{question}</hx-span>
		</hx-div>
		<hx-button class="task-subsessions" type="button">
			<hx-span class="task-dot" aria-hidden="true"></hx-span>
			<hx-span class="task-count">{subsessionsLabel}</hx-span>
			<hx-svg class="task-chevron" viewBox="0 0 24 24" aria-hidden="true">
				<hx-svg-path d="m6 9 6 6 6-6"></hx-svg-path>
			</hx-svg>
		</hx-button>
	</hx-div>
</Card>

<style>
	.task-list-item {
		display: flex;
		flex-direction: column;
	}

	.task-title {
		margin: 0;
		font-size: 13px;
		font-weight: 600;
		line-height: 16px;
		color: var(--hx-color-text);
	}

	.task-meta {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 9px;
		min-width: 0;
	}

	.task-state {
		display: inline-flex;
		align-items: center;
		flex: none;
		box-sizing: border-box;
		height: 20px;
		padding: 0 8px;
		border-radius: 999px;
		background: var(--hx-color-error-soft);
		color: var(--hx-color-text);
		font-size: 11px;
		font-weight: 400;
		line-height: 1;
		white-space: nowrap;
	}

	.task-project {
		font-size: 11px;
		font-weight: 400;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	.task-question {
		margin-top: 10px;
		font-size: 11px;
		font-weight: 400;
		line-height: 15px;
		color: var(--hx-color-text-supporting);
	}

	.task-ask {
		font-weight: 600;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	.task-subsessions {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		align-self: flex-start;
		box-sizing: border-box;
		height: 22px;
		margin: 10px 0 0;
		padding: 0 8px 0 10px;
		border: 1px solid var(--hx-color-border);
		border-radius: 6px;
		background: var(--hx-color-control);
		color: var(--hx-color-text);
		font: inherit;
		font-size: 11px;
		font-weight: 400;
		line-height: 1;
		white-space: nowrap;
	}

	.task-dot {
		display: block;
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--hx-color-error);
	}

	.task-chevron {
		display: block;
		flex: none;
		width: 8px;
		height: 8px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
	}
</style>
