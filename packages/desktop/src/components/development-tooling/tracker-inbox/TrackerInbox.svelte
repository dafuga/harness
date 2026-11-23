<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_trkinbox05 -->
<script lang="ts">
	import { onMount } from 'svelte';
	import type {
		InboxFilter,
		InboxOverview,
		InboxRow,
		InboxWriteView,
		TrackerInboxSource
	} from '../../../models/development-tooling/TrackerInbox.types';
	import {
		bucketLabels,
		countBuckets,
		filterRows,
		inboxFilters,
		writeView
	} from '../../../lib/development-tooling/tracker-inbox/trackerInbox';
	import HtmlButton from '$shared/shared-primitives/atoms/HtmlButton.svelte';
	import HtmlForm from '$shared/shared-primitives/atoms/HtmlForm.svelte';
	import HtmlH1 from '$shared/shared-primitives/atoms/HtmlH1.svelte';
	import HtmlH2 from '$shared/shared-primitives/atoms/HtmlH2.svelte';
	import HtmlHeader from '$shared/shared-primitives/atoms/HtmlHeader.svelte';
	import HtmlInputSearch from '$shared/shared-primitives/atoms/HtmlInputSearch.svelte';
	import HtmlNav from '$shared/shared-primitives/atoms/HtmlNav.svelte';
	import HtmlP from '$shared/shared-primitives/atoms/HtmlP.svelte';
	import HtmlSection from '$shared/shared-primitives/atoms/HtmlSection.svelte';
	import HtmlSpan from '$shared/shared-primitives/atoms/HtmlSpan.svelte';
	import TrackerInboxDetail from './TrackerInboxDetail.svelte';
	import TrackerInboxRows from './TrackerInboxRows.svelte';
	import TrackerInboxWrites from './TrackerInboxWrites.svelte';

	let { source }: { source: TrackerInboxSource } = $props();

	let overview = $state.raw<InboxOverview | null>(null);
	let loadFailure = $state('');
	let filter = $state<InboxFilter>('needs-you');
	let query = $state('');
	let found = $state.raw<InboxRow[] | null>(null);
	let selected = $state<string | null>(null);
	let writes = $state.raw<InboxWriteView[]>([]);
	let freshness = $state<'current' | 'stale' | 'unavailable'>('unavailable');
	let lastSyncedAt = $state<string | null>(null);

	const counts = $derived(countBuckets(overview?.rows ?? []));
	const listed = $derived(filterRows(overview?.rows ?? [], filter));

	function note(reply: { freshness: typeof freshness; lastSyncedAt: string | null }) {
		freshness = reply.freshness;
		lastSyncedAt = reply.lastSyncedAt;
	}

	/** Reloads the decision list and the write states. Called after every confirmed write. */
	export async function reload(): Promise<void> {
		const [status, outbox] = await Promise.all([source.overview(), source.writes()]);
		note(status);
		overview = status.value ?? null;
		loadFailure = status.value
			? ''
			: status.code === 'denied' || status.code === 'noReplica'
				? 'No Tracker copy is on this phone yet. Connect to your computer to sync it.'
				: 'The Tracker copy on this phone could not be read.';
		writes = (outbox.value ?? []).map(writeView);
	}

	async function search(term: string) {
		if (term.trim() === '') {
			found = null;
			return;
		}
		const reply = await source.search(term.trim());
		note(reply);
		found = reply.value ?? [];
	}

	function choose(id: string) {
		selected = id;
	}

	onMount(() => void reload());
</script>

<HtmlSection class="inbox" aria-label="Tracker decisions">
	<HtmlHeader class="inbox-head">
		<HtmlH1>Needs you</HtmlH1>
		<HtmlP class="meta">
			{#if freshness === 'current'}
				Synced {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString() : 'just now'}
			{:else if freshness === 'stale'}
				Showing the last copy. It may be out of date.
			{:else}
				No live copy. Writes wait until the phone reconnects.
			{/if}
		</HtmlP>
	</HtmlHeader>

	{#if loadFailure}
		<HtmlP class="meta" role="status">{loadFailure}</HtmlP>
	{:else if overview}
		<HtmlNav class="filters" aria-label="Filter items">
			{#each inboxFilters as name (name)}
				<HtmlButton
					type="button"
					class="filter"
					aria-pressed={filter === name}
					data-bucket={name}
					onclick={() => (filter = name)}
				>
					{name === 'all' ? 'All' : bucketLabels[name]}
					<HtmlSpan class="count">{counts[name]}</HtmlSpan>
				</HtmlButton>
			{/each}
		</HtmlNav>

		<HtmlForm
			class="search"
			onsubmit={(event: SubmitEvent) => {
				event.preventDefault();
				void search(query);
			}}
		>
			<HtmlInputSearch
				aria-label="Search items by ID or title"
				placeholder="Search by ID or title"
				maxlength="160"
				value={query}
				oninput={(event: Event) => (query = (event.currentTarget as HTMLInputElement).value)}
			/>
		</HtmlForm>

		{#if found}
			<HtmlH2>Search results</HtmlH2>
			<TrackerInboxRows
				rows={found}
				{selected}
				label="Search results"
				empty="Nothing on this phone matches that search."
				onselect={choose}
			/>
		{:else}
			<TrackerInboxRows
				rows={listed}
				{selected}
				label={filter === 'all' ? 'All items' : bucketLabels[filter]}
				empty="Nothing here right now."
				onselect={choose}
			/>
			{#if overview.needsYouCapped && filter === 'needs-you'}
				<HtmlP class="meta"
					>Only the most recent Needs you items are on this phone. Search for others.</HtmlP
				>
			{/if}
		{/if}

		{#if selected}
			<TrackerInboxDetail {source} id={selected} onchanged={reload} />
		{/if}

		<TrackerInboxWrites {source} {writes} onchanged={reload} />
	{:else}
		<HtmlP class="meta" role="status">Loading the Tracker copy on this phone.</HtmlP>
	{/if}
</HtmlSection>

<style>
	:global(.inbox) {
		display: grid;
		gap: var(--hx-space-12);
		padding: var(--hx-space-16);
		color: var(--hx-color-text);
	}
	:global(.inbox h1) {
		margin: 0;
		font-size: var(--hx-type-size-base);
	}
	:global(.inbox .meta) {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		margin: 0;
	}
	:global(.filters) {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-6);
	}
	:global(.inbox button.filter) {
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		border-radius: var(--hx-radius-small);
		padding: var(--hx-space-8) var(--hx-space-10);
		font: inherit;
	}
	:global(.inbox button.filter[aria-pressed='true']) {
		border-color: var(--hx-color-primary);
	}
	:global(.count) {
		margin-left: var(--hx-space-6);
		color: var(--hx-color-text-muted);
	}
	:global(.inbox input[type='search']) {
		width: 100%;
		box-sizing: border-box;
		padding: var(--hx-space-8);
		font: inherit;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-small);
	}
</style>
