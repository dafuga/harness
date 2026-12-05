<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		sessions: [
			{
				sourceLabel: 'openai.com - Sign in',
				sourceHref: 'https://openai.com',
				sourceLinked: false,
				host: 'daniel-primary-mbp',
				taskLabel: 'Task',
				task: 'Rotate OpenAI key',
				status: 'live',
				startedLabel: 'Started',
				started: '23:41',
				viewerLabel: 'Open viewer'
			},
			{
				sourceLabel: 'github.com/settings/tokens',
				sourceHref: 'https://github.com/settings/tokens',
				sourceLinked: true,
				host: 'harbor-mbp-2',
				taskLabel: 'Session for',
				task: 'Harness UI Work',
				status: 'idle 6 min',
				startedLabel: 'Started',
				started: '23:12',
				viewerLabel: 'Open viewer'
			},
			{
				sourceLabel: 'staging.buildflexity.com/admin',
				sourceHref: 'https://staging.buildflexity.com/admin',
				sourceLinked: true,
				host: 'daniel-primary-mbp',
				taskLabel: 'Task',
				task: 'BuildFlexity staging deploy',
				status: 'live',
				startedLabel: 'Started',
				started: '22:58',
				viewerLabel: 'Open viewer'
			}
		]
	};
</script>

<script lang="ts">
	import SessionCard from './SessionCard.svelte';

	let {
		sessions
	}: {
		sessions: Array<{
			sourceLabel: string;
			sourceHref: string;
			sourceLinked: boolean;
			host: string;
			taskLabel: string;
			task: string;
			status: string;
			startedLabel: string;
			started: string;
			viewerLabel: string;
		}>;
	} = $props();
</script>

<hx-ul class="browser-session-list" data-harness-component="browser-session-list">
	{#each sessions as session}
		<hx-li
			class="browser-session-list__item"
			class:browser-session-list__item--linked={session.sourceLinked}
		>
			<SessionCard {...session} />
		</hx-li>
	{/each}
</hx-ul>

<style>
	.browser-session-list {
		display: grid;
		gap: var(--hx-space-12);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.browser-session-list__item {
		margin: 0;
		padding: 0;
	}

	.browser-session-list__item--linked :global(.session-card__link) {
		color: var(--hx-color-info-ink);
		text-decoration: underline;
	}

	.browser-session-list :global(.status-badge.warning) {
		background: var(--hx-color-warning-soft);
		border: 1px solid var(--hx-color-warning-line);
		color: var(--hx-color-warning-ink);
		padding: var(--hx-space-3) var(--hx-space-10);
		line-height: 1.4;
	}
</style>
