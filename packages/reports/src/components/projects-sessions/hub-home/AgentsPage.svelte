<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import AgentCard from './AgentCard.svelte';
	import type { DirectoryAgent } from './hubPersonalAgentsProjection';
	import type { HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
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
		live:
			| readonly (Pick<HomeAgent, 'id' | 'state' | 'machine' | 'model'> & {
					itemId?: string | null;
			  })[]
			| null;
		open: (id: string) => void;
		chat: (id: string, trigger: HTMLElement) => void;
		add?: () => void;
	} = $props();
	const cards = $derived.by(() => {
		const directory =
			agents.find((agent) => agent.area === 'work' && agent.directory)?.directory ?? [];
		const rows = new Map(directory.map((row) => [row.agent.id, row]));
		const direct = agents.map((agent) => {
			const row = rows.get(agent.id);
			rows.delete(agent.id);
			const listed = live?.find((entry) => entry.id === agent.id && agent.area === 'work');
			return {
				agent: row && listed ? { ...row.agent, name: agent.name } : agent,
				source: listed ? (row?.source ?? listed) : undefined,
				actionable: !row || Boolean(listed)
			};
		});
		for (const { id } of live ?? []) rows.delete(id);
		const folded = [...rows.values()].map((row) => ({ ...row, actionable: false }));
		return [...direct, ...folded];
	});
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

<hx-section class="oh-page" data-harness-component="agents-page" aria-label="Agents">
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
		gap: 12px;
		justify-content: space-between;
		flex-wrap: wrap;
	}
	.heading button {
		background: var(--oh-warn);
		color: #221809;
		font: inherit;
		font-size: 14px;
		font-weight: 600;
		padding: 0 18px;
		border: 0;
		border-radius: 24px;
		min-height: 44px;
		cursor: pointer;
	}
	.cards {
		display: grid;
		gap: var(--hx-space-16);
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
		align-items: stretch;
	}
</style>
