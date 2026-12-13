<script lang="ts">
let { agents = [], summary = "", scopeOptions = [], selectedScope = "" }: { agents: { id: string; name: string; phoneName: string; state: string; task: string; iconKind: string; highlighted: boolean }[]; summary: string; scopeOptions: string[]; selectedScope: string } = $props();
</script>

<section
	class="agents-page"
	data-part="agents-heading-and-scope"
	data-scope={selectedScope}
	data-scope-count={scopeOptions.length}
>
	<header class="agents-header">
		<h1 class="agents-title">Agents</h1>
		{#if summary}
			<p class="agents-summary">{summary}</p>
		{/if}
	</header>

	{#if agents.length === 0}
		<div class="empty-state" role="status">
			No agents available{selectedScope ? ` for ${selectedScope}` : ""}.
		</div>
	{:else}
		<div class="ny-grid" role="list" aria-label={selectedScope ? `${selectedScope} agents` : "Agents"}>
			{#each agents as row (row.id)}
				<article class="ny-tile" class:highlighted={row.highlighted} role="listitem">
					<div class="tile-identity">
						<span class="tile-icon" aria-hidden="true">
							{#if row.iconKind === "compass"}
								<svg viewBox="0 0 20 20" width="18" height="18" fill="none">
									<circle cx="10" cy="10" r="7.25" stroke="currentColor" stroke-width="1.5" />
									<polygon points="12.8,7.2 10.9,10.9 7.2,12.8 9.1,9.1" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
								</svg>
							{:else if row.iconKind === "clock"}
								<svg viewBox="0 0 20 20" width="18" height="18" fill="none">
									<circle cx="10" cy="10" r="7.25" stroke="currentColor" stroke-width="1.5" />
									<path d="M10 6.2V10l2.6 1.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
								</svg>
							{:else if row.iconKind === "globe"}
								<svg viewBox="0 0 20 20" width="18" height="18" fill="none">
									<circle cx="10" cy="10" r="7.25" stroke="currentColor" stroke-width="1.5" />
									<ellipse cx="10" cy="10" rx="3.2" ry="7.25" stroke="currentColor" stroke-width="1.3" />
									<path d="M3.2 10h13.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
								</svg>
							{:else if row.iconKind === "mountain"}
								<svg viewBox="0 0 20 20" width="18" height="18" fill="none">
									<path d="M2.8 14.5l4.4-7.2 2.9 4.5 2.2-3 4.9 5.7H2.8z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
								</svg>
							{:else}
								<svg viewBox="0 0 20 20" width="18" height="18" fill="none">
									<circle cx="10" cy="10" r="6.5" stroke="currentColor" stroke-width="1.5" />
								</svg>
							{/if}
						</span>
						<div class="tile-meta">
							<span class="tile-name tile-name--full">{row.name}</span>
							<span class="tile-name tile-name--phone">{row.phoneName || row.name}</span>
							<span class="tile-state">{row.state || "Unavailable"}</span>
						</div>
					</div>

					<div class="tile-body">
						<h2 class="tile-task">{row.task}</h2>
						<button type="button" class="ny-chat" data-agent-id={row.id}>
							<span>Open chat</span>
							<svg class="arrow-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
								<path d="M3 8h9.5M9 4.5L12.5 8 9 11.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
						</button>
					</div>
				</article>
			{/each}
		</div>
	{/if}
</section>

<style>
	.agents-page {
		width: 100%;
		padding: 0;
		margin: 0;
		box-sizing: border-box;
		font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
		color: #141923;
	}

	.agents-header {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.agents-title {
		margin: 0;
		font-size: 2rem;
		font-weight: 700;
		line-height: 1.15;
		letter-spacing: -0.025em;
		color: #141923;
	}

	.agents-summary {
		margin: 0;
		font-size: 0.9375rem;
		line-height: 1.45;
		color: #5b616e;
	}

	.empty-state {
		margin-top: 116px;
		padding: 24px;
		border-radius: 14px;
		border: 1px solid #dfe4ec;
		background: #f8f9fb;
		color: #5b616e;
		font-size: 0.9375rem;
	}

	.ny-grid {
		margin-top: 116px;
		width: 100%;
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 16px;
		box-sizing: border-box;
	}

	.ny-tile {
		aspect-ratio: 1 / 1;
		min-width: 0;
		padding: 20px;
		border-radius: 16px;
		border: 1px solid #dfe4ec;
		background: #eef1f5;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 12px;
		box-sizing: border-box;
	}

	.ny-tile:nth-child(4n + 2) {
		background: #edf0f5;
	}

	.ny-tile:nth-child(4n + 3) {
		background: #f8f9fb;
	}

	.ny-tile:nth-child(4n + 4) {
		background: #e9edf4;
	}

	.ny-tile.highlighted {
		background: linear-gradient(180deg, #faecc4 0%, #fdf7e6 58%, #ffffff 100%);
		border-color: #ecd282;
		box-shadow: inset 0 3px 0 0 #f0b922;
	}

	.tile-identity {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.tile-icon {
		flex: 0 0 32px;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: #e2e7ef;
		color: #364152;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.ny-tile.highlighted .tile-icon {
		border-radius: 10px;
		background: #fffdf6;
		border: 1px solid #e6c665;
		color: #6b4e0b;
	}

	.tile-meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.tile-name {
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.25;
		color: #141923;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tile-name--phone {
		display: none;
	}

	.tile-state {
		font-size: 0.75rem;
		line-height: 1.3;
		color: #5f6673;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ny-tile.highlighted .tile-state {
		color: #8a6310;
	}

	.tile-body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 12px;
		min-width: 0;
	}

	.tile-task {
		margin: 0;
		font-size: 1rem;
		font-weight: 700;
		line-height: 1.3;
		color: #141923;
		word-break: break-word;
	}

	.ny-chat {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 8px 14px;
		border-radius: 9999px;
		border: 1px solid #cfd6e0;
		background: #ffffff;
		color: #141923;
		font-family: inherit;
		font-size: 0.8125rem;
		font-weight: 600;
		line-height: 1.2;
		cursor: pointer;
		white-space: nowrap;
	}

	.ny-tile.highlighted .ny-chat {
		background: #f2be35;
		border-color: #e5ae1c;
		color: #141923;
	}

	.ny-chat:focus-visible {
		outline: 2px solid #141923;
		outline-offset: 2px;
	}

	.arrow-icon {
		flex-shrink: 0;
	}

	@media (max-width: 1023px) {
		.empty-state,
		.ny-grid {
			margin-top: 80px;
		}

		.ny-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 14px;
		}
	}

	@media (max-width: 639px) {
		.agents-title {
			font-size: 1.625rem;
		}

		.agents-summary {
			font-size: 0.875rem;
		}

		.empty-state,
		.ny-grid {
			margin-top: 64px;
		}

		.ny-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 10px;
			padding-bottom: 84px;
		}

		.ny-tile {
			padding: 12px;
			border-radius: 14px;
			gap: 8px;
		}

		.tile-icon {
			flex: 0 0 26px;
			width: 26px;
			height: 26px;
		}

		.tile-name--full {
			display: none;
		}

		.tile-name--phone {
			display: block;
			font-size: 0.8125rem;
		}

		.tile-state {
			font-size: 0.6875rem;
		}

		.tile-body {
			gap: 8px;
		}

		.tile-task {
			font-size: 0.875rem;
		}

		.ny-chat {
			padding: 6px 11px;
			font-size: 0.75rem;
		}
	}
</style>
