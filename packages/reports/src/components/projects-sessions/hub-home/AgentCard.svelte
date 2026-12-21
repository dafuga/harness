<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { formatModelName } from '$reports/lib/projects-sessions/hub-home/modelDisplayName';
	import { formatProjectName } from '$reports/lib/projects-sessions/hub-home/projectDisplayName';
	import type { AgentCardProps } from './AgentCard.types';
	import WayfinderMap from './WayfinderMap.svelte';
	let { map, agent, source, open, chat }: AgentCardProps = $props();
	const activityId = $props.id();
	let expanded = $state(false);
	const preview = $derived.by(() => {
		const text = agent.activity;
		if (text.length <= 88) return text;
		const end = new Intl.Segmenter().segment(text).containing(88)?.index ?? 88;
		const space = text.lastIndexOf(' ', end);
		return text.slice(0, space > 44 ? space : end).trimEnd() + '…';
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
		gap: 0;
		overflow-wrap: anywhere;
		text-align: left;
		background: var(--hx-color-surface-raised);
		border: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
		border-radius: 16px;
		padding: 16px;
	}
	.top {
		min-height: 24px;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.body {
		margin: 10px 0 12px;
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.activity {
		font-size: 14.5px;
		line-height: 1.5;
	}
	.meta {
		color: var(--oh-muted, var(--hx-color-text-muted));
		font-size: 13.5px;
		line-height: 1.5;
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
		font-size: 16px;
		font-weight: 650;
		text-align: left;
	}
	button.name {
		margin-block: calc(var(--hx-space-10) * -1);
	}
	.state-dot {
		background: var(--oh-ok, var(--hx-color-success));
		height: var(--hx-space-8);
		flex: 0 0 var(--hx-space-8);
		border-radius: var(--hx-radius-round);
	}
	.chat {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		justify-self: start;
		width: fit-content;
		height: 32px;
		min-height: 32px;
		padding-inline: 12px;
		font-size: 13px;
		font-weight: 600;
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
		background: var(--hx-color-surface-raised);
	}
	@media (max-width: 640px) {
		article.oh-group {
			padding: 14px;
		}
		.chat {
			height: 40px;
			min-height: 40px;
		}
		article.oh-group :global(a[data-part="WayfinderMap"] > span:last-child) {
			text-wrap: balance;
			max-width: 32ch;
		}
	}
	.chat:hover {
		background: color-mix(in srgb, var(--hx-color-text-muted) 22%, var(--hx-color-border));
	}
	.toggle {
		justify-self: start;
		font-size: var(--hx-type-size-compact);
		color: var(--oh-muted, var(--hx-color-text-muted));
		text-decoration: underline;
	}
	.badge {
		flex: none;
		max-inline-size: 65%;
		text-align: center;
		font-size: var(--hx-type-size-xs);
		line-height: var(--hx-style-leading-normal);
		color: var(--oh-muted, var(--hx-color-text-muted));
		background: var(--oh-line, var(--hx-color-border));
		border-radius: var(--hx-radius-pill);
		padding: var(--hx-space-2) var(--hx-space-10);
		font-weight: var(--hx-style-weight-semibold);
		white-space: nowrap;
		overflow-wrap: anywhere;
	}
	.badge[data-status='Needs you'],
	.badge[data-status='running'],
	.badge[data-status='ready'] {
		background: color-mix(in srgb, currentColor 14%, transparent);
	}
	.badge[data-status='Needs you'] {
		color: var(--oh-warn, var(--hx-color-warning));
	}
	article.oh-group p {
		color: inherit;
	}
	.state-dot[data-tone='working'] {
		background: var(--oh-info, var(--hx-color-info));
	}
	.badge[data-status='running'] {
		color: var(--oh-info, var(--hx-color-info));
	}
	.badge[data-status='ready'] {
		color: var(--oh-ok, var(--hx-color-success));
	}
	.state-dot[data-tone='needs'] {
		background: var(--oh-warn, var(--hx-color-warning));
	}
	.state-dot[data-tone='offline'] {
		background: var(--oh-muted, var(--hx-color-text-muted));
	}
	article.oh-group :global(a[data-part="WayfinderMap"]) {
		display: grid;
		gap: 6px;
		padding: 11px 12px;
		margin: 0 0 12px;
		background: rgba(128,128,128,.06);
		border-radius: 12px;
		line-height: 1.5;
		font-size: 13px;
	}
	article.oh-group :global(a[data-part="WayfinderMap"] > strong) {
		font-size: 15px;
		font-weight: 700;
		line-height: 1.5;
		overflow-wrap: anywhere;
	}
	article.oh-group :global(a[data-part="WayfinderMap"] > span:last-child) {
		font-size: 13px;
		line-height: 1.5;
	}
	article.oh-group :global(a[data-part="WayfinderMap"] .track),
	article.oh-group :global(a[data-part="WayfinderMap"] [data-part="WayfinderMapTrack"]) {
		height: 7px;
	}
</style>
