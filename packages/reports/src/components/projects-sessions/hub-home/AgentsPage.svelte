<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { linkedMaps } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import type { HomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLive.types';
	import { summarizeAgentCards } from '$reports/lib/projects-sessions/hub-home/AgentsFactory';
	import AgentCard from './AgentCard.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import type { DirectoryAgent } from './hubPersonalAgentsProjection';
	import { visibleAgentCards, type AgentSources } from './homePageData';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let {
		overview,
		agents,
		live,
		open,
		chat,
		canChat,
		loading = false,
		error = '',
		retry
	}: {
		overview?: HomeLiveOverview | null;
		agents: readonly DirectoryAgent[];
		live: AgentSources;
		open: (id: string) => void;
		chat: (id: string, trigger: HTMLElement) => void;
		canChat?: (id: string) => boolean;
		loading?: boolean;
		error?: string;
		retry?: () => void;
	} = $props();
	const maps = $derived(linkedMaps(overview ?? undefined));
	const cards = $derived(visibleAgentCards(agents, live));
	// A blocked ticket need not be a question. Only use the live ask for this item.
	function hasQuestion(id: string, itemId: string) {
		return live?.some(
			(row) =>
				row.id === id &&
				row.itemId === itemId &&
				'question' in row &&
				typeof row.question === 'string' &&
				row.question.trim().length > 0
		);
	}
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
			retry={retry ?? (() => window.location.reload())}
		/>
	{:else if !cards.length}
		<EmptyMessage kind="empty" title="No agents yet" text="Ask Chief of Staff for one." />
	{:else}
		<hx-div class="cards">
			{#each cards as { agent, source, actionable } (agent.id)}
				{@const map = source?.itemId ? maps.get(source.itemId) : undefined}
				<AgentCard
					{map}
					hasQuestion={map && hasQuestion(agent.id, map.itemId)}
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
		min-height: auto;
		display: flex;
		align-items: flex-start;
		gap: var(--hx-space-8);
		justify-content: flex-start;
		flex-wrap: wrap;
	}
	.heading p {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		line-height: var(--hx-style-leading-title);
		color: var(--hx-color-text-muted);
	}
	.cards {
		display: grid;
		gap: var(--hx-space-16);
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
	}
	@media (min-width: 641px) {
		:global(.hs-shell[data-page='agents'] .hs-content:has([data-part="AgentsPage"] .heading)) {
			row-gap: var(--hx-space-4);
		}
		:global(
			.hs-shell[data-page='agents'] .hs-content:has([data-part="AgentsPage"] [data-kind='empty'])
		) {
			/* Keep the prototype's summary line and the gap before the first block. */
			row-gap: var(--hx-space-40);
		}
	}
	section[data-part="AgentsPage"] :global(.oh-empty),
	section[data-part="AgentsPage"] :global(.oh-empty[role="alert"]),
	section[data-part="AgentsPage"] :global([role="alert"]) {
		background: var(--hx-color-surface-raised);
		border-radius: var(--hx-radius-xlarge);
		padding: var(--hx-space-20);
		text-align: left;
		align-items: flex-start;
		justify-items: start;
		min-height: 20px;
	}
	section[data-part="AgentsPage"] :global([role="alert"]) {
		margin-top: var(--hx-space-16);
	}
	section[data-part="AgentsPage"] :global([role="alert"] .em-text) {
		color: var(--hx-color-text-muted);
	}
	section[data-part="AgentsPage"] :global(.oh-empty :is(h1, h2, h3)) {
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-title);
		text-align: left;
		color: var(--hx-color-text);
	}
	section[data-part="AgentsPage"] :global(.oh-empty p) {
		font-size: var(--hx-type-size-compact-plus);
		line-height: var(--hx-style-leading-copy);
		color: var(--hx-color-text-muted);
		text-align: left;
	}
	section[data-part="AgentsPage"] :global(.oh-empty button) {
		color: var(--hx-color-warning);
		font-size: var(--hx-type-size-compact-plus);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-title);
		text-align: left;
	}
</style>
