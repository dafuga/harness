<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import { onMount } from 'svelte';
	import {
		readMap,
		confirmDecision,
		writable,
		type PublishedMap,
		type Decision
	} from '$reports/lib/projects-sessions/hub-home/wayfinderClient';
	let { map, plan }: { map?: MapSummary; plan?: { id: string; project: string } } = $props();
	let detail = $state.raw<PublishedMap>();
	let decision = $state<Decision>();
	let receipt = $state<{ issue: number; url: string; closed: boolean }>();
	let error = $state('');
	let loading = $state(false);
	let sending = $state(false);
	const controller = new AbortController();
	onMount(() => {
		if (plan) void refresh();
		return () => controller.abort();
	});
	async function refresh() {
		if (!plan || loading || sending || controller.signal.aborted) return;
		loading = true;
		decision = undefined;
		error = '';
		try {
			detail = await readMap(plan.id, plan.project, controller.signal);
		} catch {
			error = 'Map unavailable. Check access or try again later.';
		} finally {
			loading = false;
		}
	}
	async function confirm() {
		if (!decision || !detail || sending || loading || error) return;
		sending = true;
		receipt = undefined;
		try {
			const result = await confirmDecision(detail, decision);
			if ('receipt' in result) receipt = result.receipt;
			else error = result.error;
		} catch {
			error = 'Action unconfirmed. Check GitHub before trying again.';
		} finally {
			sending = false;
		}
		if (receipt) await refresh();
	}
	const editable = $derived(detail && !error && !loading && !sending && !detail.stale && detail.canWrite);

	const progress = $derived(map?.progress);
	const done = $derived(progress?.done);
	const total = $derived(progress?.total);
</script>

{#if map}
	<hx-a href={map.url} target="_blank" rel="noopener noreferrer" data-harness-component="wayfinder-map">
		<hx-span>Wayfinder map</hx-span>
		<hx-strong>{map.title}</hx-strong>
		{#if progress && done != null && total != null && done >= 0 && total >= done}
			{#if total > 0}<hx-span class="track"
					><hx-span class="fill" style:width={(100 * done) / total + '%'}></hx-span></hx-span
				>{/if}
			<hx-span
				>{done} of {total} tickets done{#if progress.working != null}
					· {progress.working} working{/if}{#if progress.blocked != null}
					· {progress.blocked} blocked{/if}</hx-span
			>
			{#if progress.error || progress.failedAt}<hx-span>Last known counts · update unavailable</hx-span>{/if}
		{:else}<hx-span>Ticket counts unavailable</hx-span>{/if}
	</hx-a>
{:else if plan}
	<hx-section aria-label="Wayfinder map" data-harness-component="wayfinder-map">
		<hx-strong>Wayfinder map</hx-strong>
		{#if receipt}
			<hx-div role="status"
				><hx-a href={receipt.url} target="_blank" rel="noopener noreferrer">
					{receipt.closed ? 'Answered and closed ticket' : 'Approved map'} #{receipt.issue} · View receipt</hx-a
				></hx-div
			>
		{/if}
		{#if error}<hx-p role="alert">{error}</hx-p>{/if}
		{#if loading || (!detail && !error)}<hx-p role="status">Loading map…</hx-p>
		{:else}<hx-button type="button" disabled={sending} onclick={refresh}>Refresh map</hx-button>{/if}
		{#if detail}
			<hx-a href={detail.url} target="_blank" rel="noopener noreferrer">{detail.title} #{detail.id}</hx-a>
			<hx-span>{detail.stale || error ? 'Last known map' : 'Read'} · {detail.fetchedAt}</hx-span>
			{#if detail.stale}<hx-p role="status">GitHub unavailable · Read only</hx-p>
			{:else if !detail.canWrite}<hx-p>Read only</hx-p>{/if}
			{#each [['Destination', detail.destination], ['Decisions', detail.decisions], ['Open questions', detail.openQuestions]] as section}
				<hx-strong>{section[0]}</hx-strong>
				<hx-p>{section[1] || 'None recorded'}</hx-p>
			{/each}
			{#if detail.approved}<hx-span>Map approved</hx-span>
			{:else if editable && !decision && !receipt?.url.startsWith(detail.url + '#')}
				<hx-button type="button" onclick={() => (decision = 'approve')}>Approve map</hx-button>
			{/if}
			{#if !decision}
				<hx-strong>Tickets</hx-strong>
				{#each detail.tickets as ticket (ticket.id)}
					<hx-a href={ticket.url} target="_blank" rel="noopener noreferrer"
						>#{ticket.id}
						{ticket.title}
						<hx-span>{ticket.state} · {ticket.assignees.join(', ') || 'Unassigned'}</hx-span></hx-a
					>
					{#if editable && ticket.state === 'open' && receipt?.issue !== ticket.id}
						<hx-button type="button" onclick={() => (decision = { id: ticket.id, answer: '' })}
							>Answer #{ticket.id}</hx-button
						>
					{/if}
				{:else}<hx-p>No tickets linked.</hx-p>{/each}
			{:else}
				{#if decision === 'approve'}
					<hx-p>Post approval on GitHub for map #{detail.id}?</hx-p>
				{:else}
					{@const selected = decision}
					{@const target = detail.tickets.find((t) => t.id === selected.id)}
					<hx-strong>#{selected.id} {target?.title}</hx-strong>
					<hx-p>{target?.body}</hx-p>
					<hx-textarea
						aria-label="Answer for ticket #{selected.id}"
						rows={5}
						maxlength={8000}
						bind:value={selected.answer}
						disabled={sending}
					></hx-textarea>
					<hx-p>Post this answer on GitHub and close ticket #{selected.id}?</hx-p>
				{/if}
				<hx-button
					type="button"
					disabled={!editable ||
						!writable(detail, decision) ||
						(decision !== 'approve' && !decision.answer.trim())}
					onclick={confirm}
					>{sending
						? 'Sending…'
						: decision === 'approve'
							? 'Confirm approval'
							: 'Answer and close ticket'}</hx-button
				>
				<hx-button type="button" disabled={sending} onclick={() => (decision = undefined)}>Cancel</hx-button>
			{/if}
		{/if}
	</hx-section>
{/if}

<style>
	section {
		display: grid;
		gap: var(--hx-space-8);
		overflow-wrap: anywhere;
		min-width: 0;
	}
	p {
		white-space: pre-wrap;
		margin: 0;
	}
	button,
	textarea {
		font: inherit;
		color: inherit;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-control);
		min-height: var(--hx-space-44);
		padding: var(--hx-space-8);
		min-width: 0;
	}
	button:disabled {
		color: var(--hx-color-text-muted);
	}
	button:enabled {
		cursor: pointer;
	}

	a {
		display: grid;
		gap: 8px;
		min-width: 0;
		overflow-wrap: anywhere;
		text-decoration: none;
		color: inherit;
		border-radius: 12px;
		border: 1px solid var(--oh-line);
		padding: 12px;
		background: var(--oh-card);
		margin-bottom: 10px;
	}
	a:hover {
		border-color: var(--oh-warn);
	}
	span {
		font-size: 13px;
		color: var(--oh-muted);
	}
	.track,
	.fill {
		display: block;
		height: 6px;
		border-radius: 8px;
		background: var(--oh-line);
	}
	.fill {
		background: var(--oh-ok);
	}
</style>
