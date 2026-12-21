<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import { summarizeAgentCards } from '$reports/lib/projects-sessions/hub-home/AgentsFactory';
	import AgentCard from './AgentCard.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import type { DirectoryAgent } from './hubPersonalAgentsProjection';
	import { visibleAgentCards, type AgentSources } from './homePageData';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let {
		maps,
		agents,
		live,
		open,
		chat,
		canChat,
		loading = false,
		error = '',
		retry
	}: {
		maps?: ReadonlyMap<string, MapSummary>;
		agents: readonly DirectoryAgent[];
		live: AgentSources;
		open: (id: string) => void;
		chat: (id: string, trigger: HTMLElement) => void;
		canChat?: (id: string) => boolean;
		loading?: boolean;
		error?: string;
		retry?: () => void;
	} = $props();
	const cards = $derived(visibleAgentCards(agents, live));
	const summary = $derived.by(() => {
		if (loading || error || !cards.length) return '';
		return summarizeAgentCards(cards, live).label;
	});
</script>

<hx-section
	class="oh-page"
	data-part="AgentsPage"
	data-harness-component="agents-page"
	aria-label="Agents"
>
	{#if summary}
		<hx-div class="heading"><hx-p role="status">{summary}</hx-p></hx-div>
	{/if}
	{#if loading}
		<EmptyMessage kind="loading" title="Loading agents" text="Checking live agent sessions." />
	{:else if error || (!cards.length && live === null)}
		<EmptyMessage
			kind="error"
			title="Agents unavailable"
			text={error || 'Could not load agent sessions.'}
			{retry}
		/>
	{:else if !cards.length}
		<EmptyMessage kind="empty" title="No agents yet" text="Ask Chief of Staff for one." />
	{:else}
		<hx-div class="cards">
			{#each cards as { agent, source, actionable } (agent.id)}
				<AgentCard
					map={source?.itemId ? maps?.get(source.itemId) : undefined}
					{agent}
					{source}
					open={actionable ? () => open(agent.id) : undefined}
					chat={actionable || canChat?.(agent.id)
						? (trigger) => chat(agent.id, trigger)
						: undefined}
				/>
			{/each}
		</hx-div>
	{/if}
</hx-section>

<style>
	.heading {
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		justify-content: space-between;
		flex-wrap: wrap;
	}
	.cards {
		display: grid;
		gap: var(--hx-space-14);
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
		align-items: stretch;
	}
</style>
