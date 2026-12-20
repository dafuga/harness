<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import AgentCard from './AgentCard.svelte';
	import type { DirectoryAgent } from './hubPersonalAgentsProjection';
	import { visibleAgentCards, type AgentSources } from './homePageData';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let {
		maps,
		agents,
		live,
		open,
		chat,
		add
	}: {
		maps?: ReadonlyMap<string, MapSummary>;
		agents: readonly DirectoryAgent[];
		live: AgentSources;
		open: (id: string) => void;
		chat: (id: string, trigger: HTMLElement) => void;
		add?: () => void;
	} = $props();
	const cards = $derived(visibleAgentCards(agents, live));
	const summary = $derived.by(() => {
		if (!cards.length && live === null) return '';
		let running = 0,
			ready = 0,
			offline = 0,
			needs = 0;
		for (const { agent, source } of cards) {
			if (source?.state === 'offline') offline++;
			else if (agent.status.tone === 'working') running++;
			else if (agent.status.tone === 'needs') needs++;
			else ready++;
		}
		return [
			running + ' running',
			ready + ' ready',
			offline + ' offline',
			needs === 1 ? '1 needs you' : needs ? needs + ' need you' : ''
		]
			.filter(Boolean)
			.join(' · ');
	});
</script>

<hx-section
	class="oh-page"
	data-part="AgentsPage"
	data-harness-component="agents-page"
	aria-label="Agents"
>
	<hx-div class="heading"
		><hx-p role="status">{summary}</hx-p>
		{#if add}<hx-button type="button" class="hp-primary-btn" aria-haspopup="dialog" onclick={add}
				>Add agent</hx-button
			>{/if}</hx-div
	>
	<hx-div class="cards">
		{#each cards as { agent, source, actionable } (agent.id)}
			<AgentCard
				map={source?.itemId ? maps?.get(source.itemId) : undefined}
				{agent}
				{source}
				open={actionable ? () => open(agent.id) : undefined}
				chat={actionable ? (trigger) => chat(agent.id, trigger) : undefined}
			/>
		{:else}<hx-p>{live === null ? 'Agents unavailable.' : 'No agents in this view.'}</hx-p>
		{/each}
	</hx-div>
</hx-section>

<style>
	.heading {
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		justify-content: space-between;
		flex-wrap: wrap;
	}
	.heading button {
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		padding: 0 var(--hx-space-18);
		border: 0;
		border-radius: var(--hx-radius-pill);
		min-height: var(--hx-space-44);
		cursor: pointer;
	}
	.cards {
		display: grid;
		gap: var(--hx-space-16);
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
		align-items: stretch;
	}
</style>
