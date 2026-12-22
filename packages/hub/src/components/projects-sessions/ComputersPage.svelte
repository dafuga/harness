<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-view overview -->
<!-- @harness-uid u_computersp86 -->
<script module lang="ts">
	export { computersPageExample as example } from './ComputersPage.examples';
</script>

<script lang="ts">
	import type { ComputerCard } from '../../lib/factories/ComputersFactory.types';
	import ComputerDetailPanel from './ComputerDetailPanel.svelte';
	import ComputerSummaryCard from './ComputerSummaryCard.svelte';
	import { derivedSummary } from './computerCardView';
	import type { ComputersPageProps } from './ComputersPage.types';
	import './ComputersPage.css';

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
	}: ComputersPageProps = $props();

	let selectedId = $state<string | null>(null);
	const selected = $derived(computers.find((c) => c.id === selectedId) ?? null);
	const canShowAction = (card: ComputerCard) =>
		!readOnly && card.online && card.canControl && Boolean(onModeIntent);
	const mode = $derived({ pendingComputerId, pendingAction, onModeIntent });
</script>

<hx-main data-part="ComputersPage" class="hx-page" aria-label="Computers">
	<hx-header class="hx-head">
		<hx-div class="hx-head-copy">
			<hx-h1>Computers</hx-h1>
			{#if computers.length === 0}
				<hx-p class="hx-muted hx-summary hx-summary-blank" aria-hidden="true"></hx-p>
			{:else}
				<hx-p class="hx-muted hx-summary">{derivedSummary(computers, summary)}</hx-p>
			{/if}
		</hx-div>
	</hx-header>

	{#if errorMessage}
		<hx-div class="hx-notice" role="alert">
			<hx-div class="hx-notice-copy">
				<hx-strong
					>{computers.length > 0 ? 'Could not refresh' : 'This page could not load'}</hx-strong
				>
				<hx-span>{errorMessage}</hx-span>
			</hx-div>
			{#if onRefresh}
				<hx-button type="button" class="hx-btn" disabled={loading} onclick={() => onRefresh?.()}>
					{loading ? 'Retrying…' : computers.length > 0 ? 'Retry' : 'Try again'}
				</hx-button>
			{/if}
		</hx-div>
	{/if}
	{#if loading && computers.length === 0 && !errorMessage}
		<hx-p class="hx-empty" role="status">Loading computers…</hx-p>
	{:else if computers.length === 0 && !errorMessage}
		<hx-div class="hx-empty">
			<hx-strong>No computers yet</hx-strong><hx-span
				>Install Harness on a computer and connect it.</hx-span
			>
		</hx-div>
	{:else if computers.length > 0}
		<hx-div class="hx-two" aria-label="Computer list">
			{#each computers as card (card.id)}
				<ComputerSummaryCard
					{card}
					{...mode}
					selected={selectedId === card.id}
					controllable={canShowAction(card)}
					onSelect={(id) => (selectedId = id)}
				/>
			{/each}
		</hx-div>
	{/if}

	{#if selected}
		<ComputerDetailPanel
			card={selected}
			{...mode}
			controllable={canShowAction(selected)}
			onClose={() => (selectedId = null)}
		/>
	{/if}
</hx-main>
