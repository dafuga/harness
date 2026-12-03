<script module lang="ts">
	export type CardRowTone = 'warning' | 'info' | 'neutral';

	export type CardRow = {
		title: string;
		due: string;
		tone: CardRowTone;
		source: string;
	};

	export const example: { heading: string; count: string; rows: CardRow[] } = {
		heading: 'Work',
		count: '7 · 2 due now',
		rows: [
			{
				title: 'Run the weekly approvals',
				due: 'Due now',
				tone: 'warning',
				source: 'Atlas · Weekly'
			},
			{
				title: 'Check the Birch payment balance',
				due: 'Due now',
				tone: 'warning',
				source: 'Birch · Daily'
			},
			{ title: 'Renew the Cedar test build', due: 'Today 18:00', tone: 'info', source: 'Cedar' },
			{
				title: 'Review the Delta store listing',
				due: 'Tomorrow 09:00',
				tone: 'info',
				source: 'Delta'
			},
			{
				title: 'Send the Atlas invoice',
				due: 'Wed 2 Dec',
				tone: 'neutral',
				source: 'Atlas · Monthly'
			},
			{
				title: 'Rotate the Birch signing key',
				due: 'Fri 4 Dec',
				tone: 'neutral',
				source: 'Birch · Due Mon 7 Dec'
			},
			{
				title: 'Plan the Cedar January release',
				due: 'Mon 7 Dec',
				tone: 'neutral',
				source: 'Cedar'
			}
		]
	};
</script>

<script lang="ts">
	type Props = {
		heading: string;
		count: string;
		rows: CardRow[];
	};

	let { heading, count, rows }: Props = $props();
</script>

<section class="card-frame">
	<header class="card-head">
		<h2 class="card-title">{heading}</h2>
		<span class="card-count">{count}</span>
	</header>
	<ul class="card-list">
		{#each rows as row, index (index)}
			<li class="card-row">
				<div class="row-main">
					<span class="row-title">{row.title}</span>
					<span class="row-meta">
						<span class="due {row.tone}">{row.due}</span>
						<span class="source">{row.source}</span>
					</span>
				</div>
				<span class="row-actions">
					<button type="button" class="icon-button" aria-label="Mark done">
						<svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" /></svg>
					</button>
					<button type="button" class="icon-button" aria-label="Remind later">
						<svg viewBox="0 0 16 16"
							><circle cx="8" cy="8" r="5.5" /><path d="M8 5.2V8l2 1.4" /></svg
						>
					</button>
				</span>
			</li>
		{/each}
	</ul>
</section>

<style>
	.card-frame {
		display: block;
		margin: 0;
		padding: 0;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border);
		border-radius: 8px;
		color: var(--hx-color-text);
		font-size: 13px;
	}

	.card-head {
		display: flex;
		align-items: baseline;
		gap: 8px;
		height: 40px;
		padding: 0 16px;
		box-sizing: border-box;
		border-bottom: 1px solid var(--hx-color-border);
	}

	.card-title {
		margin: 0;
		font-size: 13px;
		font-weight: 600;
		line-height: 20px;
		white-space: nowrap;
	}

	.card-count {
		font-size: 12px;
		line-height: 20px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	.card-list {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.card-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		height: 60px;
		padding: 9px 16px;
		box-sizing: border-box;
	}

	.card-row + .card-row {
		border-top: 1px solid var(--hx-color-border);
		height: 61px;
	}

	.row-main {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}

	.row-title {
		font-size: 13px;
		line-height: 18px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	.row-meta {
		display: flex;
		align-items: center;
		gap: 8px;
		white-space: nowrap;
	}

	.due {
		display: inline-block;
		box-sizing: border-box;
		height: 20px;
		padding: 3px 7px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 4px;
		background: none;
		font-size: 11px;
		line-height: 12px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	.due.warning {
		background: var(--hx-color-warning-soft);
		border-color: var(--hx-color-warning-line);
	}

	.due.info {
		background: var(--hx-color-info-soft);
		border-color: var(--hx-color-info-line);
	}

	.source {
		font-size: 11px;
		line-height: 14px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	.row-actions {
		display: flex;
		flex-shrink: 0;
		gap: 14px;
	}

	.icon-button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 28px;
		height: 28px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 50%;
		background: none;
		color: var(--hx-color-text-muted);
		font: inherit;
		line-height: 1;
		cursor: pointer;
	}

	.icon-button svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
