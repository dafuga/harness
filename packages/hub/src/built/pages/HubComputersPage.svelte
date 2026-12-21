<!-- @harness-view overview -->
<!-- @harness-uid u_computersp86 -->
<script module lang="ts">
	export { computersPageExample as example } from './HubComputersPage.examples';
</script>

<script lang="ts">
	import './HubComputersPage.css';
	import './HubComputersPage.parts.css';
	import ComputerCardView from '../components/shared-primitives/ComputerCard.svelte';
	import ComputerDetailPanel from '../components/shared-primitives/ComputerDetailPanel.svelte';
	import type { ComputerCard } from '../../lib/factories/ComputersFactory.types';
	import { derivedSummary } from './HubComputersPage.examples';
	import type { HubComputersPageProps } from './HubComputersPage.types';

	let {
		computers = [],
		loading = false,
		errorMessage = null,
		pendingComputerId = null,
		pendingAction = null,
		summary = null,
		readOnly = false,
		onRefresh,
		onModeIntent
	}: HubComputersPageProps = $props();

	let selectedId = $state<string | null>(null);
	const selected = $derived(computers.find((c) => c.id === selectedId) ?? null);
	const canShowAction = (card: ComputerCard) =>
		!readOnly && card.online && card.canControl && Boolean(onModeIntent);
	const skeletons = [1, 2, 3, 4, 5, 6];
</script>

<main data-part="ComputersPage" class="hx-page" aria-label="Computers">
	<header class="hx-head">
		<div class="hx-head-copy">
			<h1>Computers</h1>
			{#if loading && computers.length === 0}
				<p class="hx-muted" role="status">Loading computers…</p>
			{:else if computers.length > 0}
				<p class="hx-muted">{derivedSummary(computers, summary)}</p>
			{/if}
		</div>
	</header>

	{#if errorMessage && computers.length > 0}
		<div class="hx-notice" role="alert">
			<span>{errorMessage}</span>
			{#if onRefresh}
				<button type="button" class="hx-btn" disabled={loading} onclick={() => onRefresh?.()}>
					{loading ? 'Retrying…' : 'Retry'}
				</button>
			{/if}
		</div>
	{/if}

	{#if loading && computers.length === 0}
		<div class="hx-skeleton-grid" aria-hidden="true">
			{#each skeletons as id (id)}<div class="hx-skeleton-card"></div>{/each}
		</div>
	{:else if errorMessage && computers.length === 0}
		<div class="hx-unavailable" role="alert">
			<strong>This page could not load</strong>
			<span class="hx-muted">{errorMessage}</span>
			{#if onRefresh}
				<button
					type="button"
					class="hx-btn is-primary"
					disabled={loading}
					onclick={() => onRefresh?.()}
				>
					{loading ? 'Retrying…' : 'Retry'}
				</button>
			{/if}
		</div>
	{:else if computers.length === 0}
		<div class="hx-empty">
			<strong>No computers yet</strong>
			<span>Install Harness on a computer and connect it.</span>
		</div>
	{:else}
		<div class="hx-two" aria-label="Computer list">
			{#each computers as card (card.id)}
				<ComputerCardView
					{card}
					selected={selectedId === card.id}
					canShowActions={canShowAction(card)}
					{pendingComputerId}
					{pendingAction}
					onSelect={() => (selectedId = selectedId === card.id ? null : card.id)}
					{onModeIntent}
				/>
			{/each}
		</div>
	{/if}

	{#if selected}
		<ComputerDetailPanel
			card={selected}
			canShowActions={canShowAction(selected)}
			{pendingComputerId}
			{pendingAction}
			{onModeIntent}
			onClose={() => (selectedId = null)}
		/>
	{/if}
</main>
