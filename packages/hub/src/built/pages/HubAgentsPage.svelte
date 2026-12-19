<!-- @harness-view overview -->
<script module lang="ts">
	export const example = {
		agents: [
			{ id: 'a1', name: 'Build Coordinator', status: 'Running', task: 'Polishing Explore' },
			{ id: 'a2', name: 'Chief of Staff', status: 'Idle', task: 'Ready for next handoff' }
		],
		summary: 'Your team, ready when you are.'
	};
</script>

<script lang="ts">
	export interface AgentRow {
		id: string;
		name: string;
		status: string;
		task: string;
	}

	let {
		agents = [],
		summary = 'Your team, ready when you are.',
		onOpenChat
	}: {
		agents?: AgentRow[];
		summary?: string;
		onOpenChat?: (id: string) => void;
	} = $props();
</script>

<main class="hx-page" aria-label="Agents">
	<header class="hx-head">
		<h1>Agents</h1>
		<p class="hx-muted">{summary}</p>
	</header>

	<section class="hx-card" aria-label="Agent list">
		{#if agents.length === 0}
			<p class="hx-empty">No agents connected.</p>
		{:else}
			{#each agents as agent (agent.id)}
				<div class="hx-row">
					<div class="hx-row-copy">
						<strong>{agent.name}</strong>
						<span class="hx-muted">{agent.status} · {agent.task}</span>
					</div>
					<button type="button" class="hx-sec" onclick={() => onOpenChat?.(agent.id)}>
						Open chat
					</button>
				</div>
			{/each}
		{/if}
	</section>
</main>

<style>
	.hx-page {
		display: grid;
		align-content: start;
		min-height: 100dvh;
		box-sizing: border-box;
		gap: var(--hx-space-20);
		padding: var(--hx-space-24);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.hx-head h1 {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
	}
	.hx-card {
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		overflow: hidden;
	}
	.hx-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		padding: var(--hx-space-14) var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.hx-row:last-child {
		border-bottom: 0;
	}
	.hx-row-copy {
		display: grid;
		gap: var(--hx-space-2);
	}
	.hx-sec {
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-secondary);
		background: transparent;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.hx-muted,
	.hx-empty {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
	}
	.hx-empty {
		padding: var(--hx-space-16);
	}
</style>
