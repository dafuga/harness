<!-- @harness-view overview -->
<!-- @harness-uid u_computersp86 -->
<script module lang="ts">
	export { computersPageExample as example } from './HubComputersPage.examples';
</script>

<script lang="ts">
	import LoadMeter from '../components/shared-primitives/LoadMeter.svelte';
	import type { ComputerModeAction } from '../../lib/factories/ComputersFactory.types';
	import { availabilityHint, derivedSummary, workloadLine } from './HubComputersPage.examples';
	import type { HubComputersPageProps } from './HubComputersPage.types';

	let {
		computers = [],
		loading = false,
		errorMessage = null,
		errorCode = null,
		pendingComputerId = null,
		pendingAction = null,
		summary = null,
		lastUpdatedLabel = null,
		onRefresh,
		onModeIntent
	}: HubComputersPageProps = $props();

	const ACTION_LABELS: Record<ComputerModeAction, string> = {
		drain: 'Drain',
		pause: 'Pause',
		resume: 'Resume'
	};
</script>

<main data-part="ComputersPage" class="hx-page" aria-label="Computers">
	<header class="hx-head">
		<div class="hx-head-copy">
			<h1>Computers</h1>
			<p class="hx-muted">{derivedSummary(computers, summary)}</p>
		</div>
		<button type="button" class="hx-sec" disabled={loading} onclick={() => onRefresh?.()}>
			{loading ? 'Refreshing…' : 'Refresh'}
		</button>
	</header>

	{#if errorMessage}
		<div class="hx-notice" role="alert" data-error-code={errorCode ?? undefined}>
			{#if errorCode}<strong>{errorCode}: </strong>{/if}{errorMessage}
		</div>
	{/if}

	<section class="hx-card" aria-label="Computer list">
		{#if loading && computers.length === 0}
			<p class="hx-empty" role="status">Loading computers…</p>
		{:else if computers.length === 0}
			<p class="hx-empty">No computers reported yet.</p>
		{:else}
			{#each computers as card (card.id)}
				<article class="hx-row" data-computer-id={card.id} data-status={card.status}>
					<div class="hx-row-main">
						<div class="hx-row-top">
							<div class="hx-title-group">
								<h2>{card.id}</h2>
								{#if card.project}<span class="hx-muted">{card.project}</span>{/if}
							</div>
							<span class="hx-status" data-status={card.status}>{card.statusLabel}</span>
						</div>
						<p class="hx-muted">{availabilityHint(card)}</p>
						<LoadMeter
							cpu={card.load.cpu}
							memory={card.load.memory}
							disk={card.load.disk}
							offline={card.status === 'offline'}
							label={`${card.id} load`}
						/>
						<p class="hx-meta">{workloadLine(card)}</p>
					</div>
					<div class="hx-row-actions">
						{#if card.availableActions.length > 0}
							{#each card.availableActions as action (action)}
								{@const isPending = pendingComputerId === card.id && pendingAction === action}
								<button
									type="button"
									class="hx-sec"
									disabled={pendingComputerId === card.id}
									onclick={() => onModeIntent?.(card, action)}
									>{isPending ? `${ACTION_LABELS[action]}…` : ACTION_LABELS[action]}</button
								>
							{/each}
						{:else}
							<span class="hx-muted">No mode actions while offline</span>
						{/if}
					</div>
				</article>
			{/each}
		{/if}
	</section>

	<footer class="hx-foot">
		<span class="hx-muted"
			>{lastUpdatedLabel ? `Updated ${lastUpdatedLabel}. ` : ''}Load turns orange from 85%.</span
		>
	</footer>
</main>

<style>
	.hx-page {
		display: grid;
		align-content: start;
		box-sizing: border-box;
		min-width: 0;
		gap: var(--hx-space-16);
		padding: var(--hx-space-24);
		overflow-x: hidden;
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	.hx-head,
	.hx-row-top,
	.hx-row-actions,
	.hx-title-group,
	.hx-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
		justify-content: space-between;
	}
	.hx-row-actions,
	.hx-title-group {
		justify-content: flex-start;
	}
	.hx-head-copy,
	.hx-row,
	.hx-row-main {
		display: grid;
		gap: var(--hx-space-10);
		min-width: 0;
	}
	.hx-head h1,
	.hx-title-group h2,
	.hx-muted,
	.hx-meta,
	.hx-empty {
		margin: 0;
	}
	.hx-head h1 {
		font-size: var(--hx-type-size-2xl);
	}
	.hx-title-group h2 {
		font-size: var(--hx-type-size-sm);
		overflow-wrap: anywhere;
	}
	.hx-notice,
	.hx-card {
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.hx-notice {
		padding: var(--hx-space-12) var(--hx-space-16);
		border-color: var(--hx-color-warning-line);
		background: var(--hx-color-warning-soft);
		font-size: var(--hx-type-size-sm);
	}
	.hx-card {
		overflow: hidden;
		background: var(--hx-color-surface);
	}
	.hx-row {
		padding: var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.hx-row:last-child {
		border-bottom: 0;
	}
	.hx-status,
	.hx-sec {
		display: inline-flex;
		align-items: center;
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-pill);
		font-weight: var(--hx-style-weight-semibold);
		font-size: var(--hx-type-size-xs);
	}
	.hx-status {
		padding: var(--hx-space-4) var(--hx-space-10);
	}
	.hx-status[data-status='draining'],
	.hx-status[data-status='paused'] {
		border-color: var(--hx-color-warning-line);
		background: var(--hx-color-warning-soft);
		color: var(--hx-color-warning-ink);
	}
	.hx-sec {
		min-height: 44px;
		padding: 0 var(--hx-space-16);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		cursor: pointer;
	}
	.hx-sec:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}
	.hx-status[data-status='offline'],
	.hx-muted,
	.hx-meta,
	.hx-empty {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		overflow-wrap: anywhere;
	}
	.hx-empty {
		padding: var(--hx-space-16);
	}
	@media (max-width: 600px) {
		.hx-page {
			padding: var(--hx-space-16);
		}
	}
</style>
