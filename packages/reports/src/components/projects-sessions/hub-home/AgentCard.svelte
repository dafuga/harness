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
		open: () => void;
		chat: (trigger: HTMLElement) => void;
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
		<hx-button class="name" type="button" aria-label={'Details for ' + agent.name} onclick={open}>
			<hx-span class="dot" data-tone={status === 'offline' ? 'offline' : agent.status.tone}
			></hx-span>{agent.name}</hx-button
		>
		<hx-span class="badge" data-status={status}
			>{[source?.model, status].filter(Boolean).join(' · ')}</hx-span
		>
	</hx-div>
	{#if agent.activity}<hx-p>{agent.activity}</hx-p>{/if}
	<hx-p class="muted"
		>{source?.machine ||
			agent.followsLabel ||
			(agent.area === 'personal' ? 'Personal' : 'Work')}</hx-p
	>
	{#if map}<WayfinderMap {map} />{/if}
	<hx-button
		type="button"
		class="chat"
		aria-label={'Open chat with ' + agent.name}
		onclick={(event) => chat(event.currentTarget)}>Open chat</hx-button
	>
</hx-article>

<style>
	.top,
	.name {
		display: flex;
		gap: 8px;
		align-items: center;
		flex-wrap: wrap;
	}
	.top {
		justify-content: space-between;
	}
	button {
		font: inherit;
		color: inherit;
		border: none;
		cursor: pointer;
		min-height: 44px;
		background: none;
		padding: 0;
	}
	.name {
		font-size: 16px;
		font-weight: 600;
		overflow-wrap: anywhere;
		text-align: left;
	}
	.dot {
		background: var(--oh-ok);
		height: 8px;
		width: 8px;
		border-radius: 50%;
	}
	[data-tone='working'] {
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
	[data-tone='needs'] {
		background: var(--oh-warn);
	}
	[data-tone='offline'] {
		background: var(--oh-muted);
	}
	.badge,
	.chat {
		background: var(--oh-line);
		border-radius: 24px;
		overflow-wrap: anywhere;
		font-size: 13px;
		padding: 6px 12px;
		font-weight: 600;
	}
	.muted {
		margin: 4px 0 12px;
		color: var(--oh-muted);
	}
	p {
		overflow-wrap: anywhere;
	}
</style>
