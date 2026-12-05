<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jsk4wtkem3 -->
<script module lang="ts">
	export const example = {
		sourceLabel: 'openai.com - Sign in',
		sourceHref: 'https://openai.com',
		host: 'daniel-primary-mbp',
		taskLabel: 'Task',
		task: 'Rotate OpenAI key',
		status: 'live',
		startedLabel: 'Started',
		started: '23:41',
		viewerLabel: 'Open viewer'
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';
	import LabelValuePair from './LabelValuePair.svelte';
	import LabeledIconButton from './LabeledIconButton.svelte';
	import StatusBadge from './StatusBadge.svelte';

	let {
		sourceLabel,
		sourceHref,
		host,
		taskLabel,
		task,
		status,
		startedLabel,
		started,
		viewerLabel
	}: {
		sourceLabel: string;
		sourceHref: string;
		host: string;
		taskLabel: string;
		task: string;
		status: string;
		startedLabel: string;
		started: string;
		viewerLabel: string;
	} = $props();

	function statusTone(status: string): 'success' | 'warning' | 'neutral' {
		if (status === 'live') return 'success';
		if (status === 'idle' || status.startsWith('idle ')) return 'warning';
		return 'neutral';
	}
</script>

<CardFrame appearance="row">
	<hx-div class="session-card" data-harness-component="session-card">
		<hx-div class="session-card__source">
			<hx-svg
				class="session-card__icon"
				viewBox="0 0 16 16"
				width="16"
				height="16"
				aria-hidden="true"
				focusable="false"
			>
				<hx-svg-circle cx="8" cy="8" r="5.5"></hx-svg-circle>
				<hx-svg-path d="M2.5 8h11M8 2.5c2 2.2 2 8.8 0 11M8 2.5c-2 2.2-2 8.8 0 11"></hx-svg-path>
			</hx-svg>
			<hx-a class="session-card__link" href={sourceHref} target="_blank" rel="noopener noreferrer"
				>{sourceLabel}</hx-a
			>
		</hx-div>

		<hx-div class="session-card__host">
			<hx-svg
				class="session-card__icon"
				viewBox="0 0 16 16"
				width="16"
				height="16"
				aria-hidden="true"
				focusable="false"
			>
				<hx-svg-rect x="2.5" y="3" width="11" height="8" rx="1.5"></hx-svg-rect>
				<hx-svg-path d="M6 13.5h4M8 11v2.5"></hx-svg-path>
			</hx-svg>
			<hx-span class="session-card__host-name">{host}</hx-span>
		</hx-div>

		<LabelValuePair label={taskLabel} value={task} />

		<StatusBadge text={status} tone={statusTone(status)} />

		<LabelValuePair label={startedLabel} value={started} />

		<LabeledIconButton label={viewerLabel} />
	</hx-div>
</CardFrame>

<style>
	.session-card {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 0;
	}

	.session-card__source,
	.session-card__host {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		margin: 0;
		padding: 0;
	}

	.session-card__icon {
		flex: 0 0 16px;
		width: 16px;
		height: 16px;
		fill: none;
		stroke: var(--hx-color-text-muted);
		stroke-width: 1.5;
	}

	.session-card__link,
	.session-card__host-name {
		display: inline;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text);
		font-size: 14px;
		line-height: 20px;
		white-space: nowrap;
		text-decoration: none;
	}

	.session-card__link {
		font-weight: 600;
	}

	.session-card__host-name {
		font-weight: 400;
	}

	@media (min-width: 900px) {
		.session-card {
			display: grid;
			grid-template-columns:
				minmax(0, 275fr)
				minmax(0, 185fr)
				minmax(0, 202fr)
				minmax(0, 118fr)
				minmax(0, 113fr)
				auto;
			align-items: center;
			column-gap: 16px;
		}
	}
</style>
