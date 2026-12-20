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
		{#if source?.model}<hx-span class="model">{source.model}</hx-span>{/if}
		<hx-span class="badge" data-status={status}>{status}</hx-span>
	</hx-div>
	{#if agent.activity}<hx-p>{agent.activity}</hx-p>{/if}
	{#if source?.machine || agent.followsLabel}
		<hx-span class="meta">{source?.machine || agent.followsLabel}</hx-span>
	{/if}
	{#if map}<WayfinderMap {map} />{/if}
	{#if chat}
		<hx-button
			type="button"
			class="chat"
			aria-label={'Open chat with ' + agent.name}
			onclick={(event) => chat?.(event.currentTarget)}>Open chat</hx-button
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
		min-height: var(--hx-space-44);
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.model,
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
		margin-inline-end: auto;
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
		justify-self: start;
		padding-inline: var(--hx-space-16);
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line);
	}
	.model {
		max-inline-size: 40%;
		text-align: right;
	}
	.badge {
		flex: none;
		font-size: var(--hx-type-size-compact);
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
