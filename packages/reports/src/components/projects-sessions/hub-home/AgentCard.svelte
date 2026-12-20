<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { PersonalAgentSummary } from './personalAgents.types';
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

<hx-article class="oh-group" data-harness-component="agent-card">
	<hx-div class="top">
		<hx-span class="state-dot" data-tone={status === 'offline' ? 'offline' : agent.status.tone}
		></hx-span>
		{#if open}
			<hx-button class="name" type="button" aria-label={'Details for ' + agent.name} onclick={open}
				>{agent.name}</hx-button
			>
		{:else}
			<hx-strong class="name">{agent.name}</hx-strong>
		{/if}
		{#if chat}
			<hx-button
				type="button"
				class="chat"
				aria-label={'Open chat with ' + agent.name}
				onclick={(event) => chat?.(event.currentTarget)}
			>
				<hx-svg
					viewBox="0 0 24 24"
					width="22"
					height="22"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					aria-hidden="true"><hx-svg-path d="M4 4h16v13h-9l-5 4v-4H4z" /></hx-svg
				>
			</hx-button>
		{/if}
	</hx-div>
	<hx-div class="meta">
		<hx-span class="badge" data-status={status}
			>{[source?.model, status].filter(Boolean).join(' · ')}</hx-span
		>
		{#if source?.machine || agent.followsLabel}<hx-span
				>{source?.machine || agent.followsLabel}</hx-span
			>{/if}
	</hx-div>
	{#if agent.activity}<hx-p>{agent.activity}</hx-p>{/if}
	{#if map}<WayfinderMap {map} />{/if}
</hx-article>

<style>
	article.oh-group {
		display: grid;
		gap: var(--hx-space-12);
		overflow-wrap: anywhere;
	}
	.top {
		min-height: var(--hx-space-44);
	}
	.top,
	.meta {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.meta {
		flex-wrap: wrap;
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
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-semibold);
		text-align: left;
	}
	.state-dot {
		background: var(--oh-ok);
		height: var(--hx-space-8);
		flex: 0 0 var(--hx-space-8);
		border-radius: var(--hx-radius-round);
	}
	.chat {
		display: grid;
		place-items: center;
		margin-left: auto;
		flex: 0 0 var(--hx-space-44);
		border-radius: var(--hx-radius-round);
		background: var(--oh-line);
	}
	.badge {
		background: var(--oh-line);
		border-radius: var(--hx-radius-pill);
		padding: var(--hx-space-6) var(--hx-space-12);
		font-weight: var(--hx-style-weight-semibold);
	}
	.badge[data-status='Needs you'] {
		color: var(--oh-warn);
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
