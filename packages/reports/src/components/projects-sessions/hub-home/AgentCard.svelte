<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { PersonalAgentSummary } from './personalAgents.types';
	import { formatModelName } from '$reports/lib/projects-sessions/hub-home/modelDisplayName';
	import { formatProjectName } from '$reports/lib/projects-sessions/hub-home/projectDisplayName';
	import type { HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import WayfinderMap from './WayfinderMap.svelte';
	let {
		map,
		agent,
		source,
		open,
		chat
	}: {
		map?: MapSummary;
		agent: PersonalAgentSummary;
		source?: Pick<HomeAgent, 'model' | 'machine' | 'state'>;
		open?: () => void;
		chat?: (trigger: HTMLElement) => void;
	} = $props();
	const activityId = $props.id();
	let expanded = $state(false);
	const preview = $derived.by(() => {
		const text = agent.activity;
		const limit = 88;
		if (text.length <= limit) return text;
		const boundary = new Intl.Segmenter().segment(text).containing(limit)?.index ?? limit;
		const space = text.lastIndexOf(' ', boundary);
		const end = space > limit / 2 ? space : boundary;
		return text.slice(0, end).trimEnd() + '…';
	});
	const displayName = $derived(formatProjectName(agent.name) || agent.name);
	const modelLabel = $derived(formatModelName(source?.model));
	const status = $derived(
		source?.state === 'offline'
			? 'offline'
			: agent.status.tone === 'working'
				? 'running'
				: agent.status.label === 'Idle'
					? 'ready'
					: agent.status.label
	);
</script>

<hx-article class="oh-group" data-part="AgentCard" data-harness-component="agent-card">
	<hx-div class="top">
		<hx-span class="state-dot" data-tone={status === 'offline' ? 'offline' : agent.status.tone}
		></hx-span>
		{#if open}
			<hx-button class="name" type="button" aria-label={'Details for ' + displayName} onclick={open}
				>{displayName}</hx-button
			>
		{:else}
			<hx-strong class="name">{displayName}</hx-strong>
		{/if}
		<hx-span class="badge" data-status={status}
			>{modelLabel ? modelLabel + ' · ' : ''}{status}</hx-span
		>
	</hx-div>
	{#if agent.activity || source?.machine || agent.followsLabel}
		<hx-div class="body">
			{#if agent.activity}
				<hx-p class="activity" id={activityId}>{expanded ? agent.activity : preview}</hx-p>
				{#if preview !== agent.activity}
					<hx-button
						class="toggle"
						type="button"
						aria-expanded={expanded}
						aria-controls={activityId}
						aria-label={(expanded ? 'Show less' : 'Show more') + ' activity for ' + agent.name}
						onclick={() => (expanded = !expanded)}>{expanded ? 'Show less' : 'Show more'}</hx-button
					>
				{/if}
			{/if}
			{#if source?.machine || agent.followsLabel}
				<hx-span class="meta">{source?.machine || agent.followsLabel}</hx-span>
			{/if}
		</hx-div>
	{/if}
	{#if map}<WayfinderMap {map} />{/if}
	{#if chat}
		<hx-button
			type="button"
			class="chat"
			aria-label={'Open chat with ' + displayName}
			onclick={(event) => chat?.(event.currentTarget)}
			><hx-svg
				viewBox="0 0 24 24"
				width="15"
				height="15"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linejoin="round"
				stroke-linecap="round"
				aria-hidden="true"><hx-svg-path d="M4 4h16v13h-9l-5 4v-4H4z" /></hx-svg
			>Open chat</hx-button
		>
	{/if}
</hx-article>

<style>
	article.oh-group {
		display: grid;
		align-content: start;
		gap: var(--hx-space-12);
		overflow-wrap: anywhere;
	}
	.top {
		min-height: var(--hx-space-24);
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.body {
		display: grid;
		gap: var(--hx-space-4);
		min-width: 0;
	}
	.activity {
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-snug);
	}
	.meta {
		color: var(--oh-muted);
		font-size: var(--hx-type-size-compact);
	}
	button {
		font: inherit;
		color: inherit;
		border: none;
		cursor: pointer;
		min-height: var(--hx-space-44);
		background: none;
		padding: 0;
	}
	.name {
		min-width: 0;
		margin-inline-end: auto;
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-semibold);
		text-align: left;
	}
	button.name {
		margin-block: calc(var(--hx-space-10) * -1);
	}
	.state-dot {
		background: var(--oh-ok);
		height: var(--hx-space-8);
		flex: 0 0 var(--hx-space-8);
		border-radius: var(--hx-radius-round);
	}
	.chat {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-6);
		justify-self: start;
		padding-inline: var(--hx-space-14);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line);
	}
	.chat:hover {
		background: color-mix(in srgb, var(--oh-muted) 22%, var(--oh-line));
	}
	.toggle {
		justify-self: start;
		font-size: var(--hx-type-size-compact);
		color: var(--oh-muted);
		text-decoration: underline;
	}
	.badge {
		flex: none;
		max-inline-size: 60%;
		text-align: center;
		font-size: var(--hx-type-size-xs);
		line-height: var(--hx-style-leading-normal);
		color: var(--oh-muted);
		background: var(--oh-line);
		border-radius: var(--hx-radius-pill);
		padding: var(--hx-space-2) var(--hx-space-10);
		font-weight: var(--hx-style-weight-semibold);
		overflow-wrap: anywhere;
	}
	.badge[data-status='Needs you'] {
		color: var(--oh-warn);
		background: color-mix(in srgb, var(--oh-warn) 14%, transparent);
	}
	article.oh-group p {
		color: inherit;
	}
	.state-dot[data-tone='working'] {
		background: var(--oh-info);
	}
	.badge[data-status='running'] {
		color: var(--oh-info);
		background: color-mix(in srgb, var(--oh-info) 14%, transparent);
	}
	.badge[data-status='ready'] {
		color: var(--oh-ok);
		background: color-mix(in srgb, var(--oh-ok) 14%, transparent);
	}
	.state-dot[data-tone='needs'] {
		background: var(--oh-warn);
	}
	.state-dot[data-tone='offline'] {
		background: var(--oh-muted);
	}
</style>
