<!-- @harness-uid u_vtdir4z4f6 -->
<script module lang="ts">
	export const example = {
		heading: 'Work',
		count: '7 · 2 due now',
		rows: [
			{ title: 'Run the weekly approvals', dueLabel: 'Due now', sourceLabel: 'Atlas · Weekly' },
			{
				title: 'Check the Birch payment balance',
				dueLabel: 'Due now',
				sourceLabel: 'Birch · Daily'
			},
			{ title: 'Renew the Cedar test build', dueLabel: 'Today 18:00', sourceLabel: 'Cedar' },
			{ title: 'Review the Delta store listing', dueLabel: 'Tomorrow 09:00', sourceLabel: 'Delta' },
			{ title: 'Send the Atlas invoice', dueLabel: 'Wed 2 Dec', sourceLabel: 'Atlas · Monthly' },
			{
				title: 'Rotate the Birch signing key',
				dueLabel: 'Fri 4 Dec',
				sourceLabel: 'Birch · Due Mon 7 Dec'
			},
			{ title: 'Plan the Cedar January release', dueLabel: 'Mon 7 Dec', sourceLabel: 'Cedar' }
		]
	};
</script>

<script lang="ts">
	// @harness-tier molecule
	let {
		heading,
		count,
		rows
	}: {
		heading: string;
		count: string;
		rows: {
			title: string;
			dueLabel: string;
			sourceLabel: string;
		}[];
	} = $props();
</script>

<section class="card-frame">
	<header class="card-frame-head">
		<h2 class="card-frame-heading">{heading}</h2>
		<span class="card-frame-count">{count}</span>
	</header>
	<ul class="card-frame-list">
		{#each rows as row, index (index)}
			<li class="card-frame-row">
				<div class="card-frame-main">
					<p class="card-frame-title">{row.title}</p>
					<p class="card-frame-meta">
						<span class="card-frame-due">{row.dueLabel}</span>
						<span class="card-frame-source">{row.sourceLabel}</span>
					</p>
				</div>
				<span class="card-frame-actions" aria-hidden="true">
					<span class="card-frame-icon">
						<svg viewBox="0 0 16 16">
							<path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
						</svg>
					</span>
					<span class="card-frame-icon">
						<svg viewBox="0 0 16 16">
							<circle cx="8" cy="8" r="5.5" />
							<path d="M8 5v3l2 1.5" />
						</svg>
					</span>
				</span>
			</li>
		{/each}
	</ul>
</section>

<style>
	.card-frame {
		background: var(--hx-color-surface);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-panel);
		overflow: hidden;
		color: var(--hx-color-text);
	}

	.card-frame-head {
		display: flex;
		align-items: baseline;
		gap: var(--hx-space-2);
		padding: var(--hx-space-3) var(--hx-space-4);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}

	.card-frame-heading {
		margin: 0;
		font-size: var(--hx-type-size-body);
		font-weight: var(--hx-style-weight-semibold);
	}

	.card-frame-count {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-caption);
	}

	.card-frame-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.card-frame-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-3);
		min-height: 44px;
		padding: var(--hx-space-3) var(--hx-space-4);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}

	.card-frame-row:last-child {
		border-bottom: none;
	}

	.card-frame-main {
		min-width: 0;
	}

	.card-frame-title {
		margin: 0;
		font-size: var(--hx-type-size-body);
	}

	.card-frame-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-2);
		margin: var(--hx-space-1) 0 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-caption);
	}

	.card-frame-due {
		padding: 0 var(--hx-space-2);
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-inset);
		color: var(--hx-color-text);
	}

	.card-frame-actions {
		display: flex;
		flex: none;
		gap: var(--hx-space-2);
	}

	.card-frame-icon svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.card-frame-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		color: var(--hx-color-text-muted);
	}
</style>
