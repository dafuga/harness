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
			retry={retry ?? (() => window.location.reload())}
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
		min-height: 20px;
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		justify-content: space-between;
		flex-wrap: wrap;
	}
	.heading p {
		margin: 0;
		font-size: 13.5px;
		line-height: 1.5;
		color: var(--hx-color-text-muted);
	}
	.cards {
		display: grid;
		gap: var(--hx-space-14);
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
		align-items: stretch;
	}
	@media (min-width: 1000px) {
		:global(.hs-shell[data-page="agents"] .hs-content) {
			padding-inline: 28px;
			gap: 4px;
		}
	}
	@media (max-width: 640px) {
		:global(.hs-shell[data-page="agents"] .hs-content) {
			gap: 8px;
		}
		:global(.hs-shell[data-page="agents"] .hs-content > .hs-page-head) {
			box-sizing: border-box;
			width: auto;
			height: 58px;
			margin: -8px -16px 0;
			padding: 10px 16px 4px;
		}
		:global(.hs-shell[data-page="agents"] .hs-content > .hs-page-head),
		:global(.hs-shell[data-page="agents"] .hs-content > .hs-page-head .hs-page-title),
		:global(.hs-shell[data-page="agents"] .hs-content > .hs-page-head .hs-phone-title) {
			font-size: 17.5px;
			font-weight: 700;
			line-height: 1.5;
		}
	}
	section[data-part="AgentsPage"] .heading {
		min-height: 20px;
	}
	section[data-part="AgentsPage"] :global(.oh-empty),
	section[data-part="AgentsPage"] :global(.oh-empty[role="alert"]),
	section[data-part="AgentsPage"] :global([role="alert"]) {
		background: var(--hx-color-surface-raised);
		border-radius: 16px;
		padding: 16px;
		text-align: left;
		align-items: flex-start;
		justify-items: start;
		min-height: 20px;
	}
	section[data-part="AgentsPage"] :global([role="alert"]) {
		margin-top: 20px;
	}
	section[data-part="AgentsPage"] :global([role="alert"] .em-text) {
		color: var(--hx-color-text-muted);
	}
	section[data-part="AgentsPage"] :global(.oh-empty :is(h1, h2, h3)) {
		font-size: 16px;
		font-weight: 700;
		line-height: 1.5;
		text-align: left;
		color: var(--hx-color-text);
	}
	section[data-part="AgentsPage"] :global(.oh-empty p) {
		font-size: 13.5px;
		line-height: 1.5;
		color: var(--hx-color-text-muted);
		text-align: left;
	}
	section[data-part="AgentsPage"] :global(.oh-empty button) {
		color: var(--hx-color-warning);
		font-size: 13.5px;
		font-weight: 700;
		line-height: 1.5;
		text-align: left;
	}
</style>
