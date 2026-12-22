<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import './WayfinderTaskMap.css';
	import ChoiceList from './ChoiceList.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import type {
		WayfinderTaskMapActions,
		WayfinderTaskMapData,
		WayfinderTicket
	} from './wayfinderTaskMap.types';

	let {
		map,
		onStart,
		onSkip,
		onApprove,
		onAskChanges,
		onAnswer
	}: { map: WayfinderTaskMapData } & WayfinderTaskMapActions = $props();

	const tickets = $derived(map.tickets ?? []);
	const done = $derived(tickets.filter((ticket) => ticket.state === 'done').length);
	const groups = $derived(
		(
			[
				['Working now', 'work'],
				['Ready', 'ready'],
				['Waiting', 'wait'],
				['Decided so far', 'done']
			] as const
		)
			.map(([heading, state]) => ({
				heading,
				rows: tickets.filter((ticket) => ticket.state === state)
			}))
			.filter((group) => group.rows.length)
	);

	function line(ticket: WayfinderTicket): string {
		if (ticket.after?.length && ticket.state === 'wait')
			return 'After ' + ticket.after.join(', and ');
		return [ticket.note || ticket.type, ticket.who].filter(Boolean).join(' · ');
	}
</script>

{#snippet rows(list: WayfinderTicket[])}
	<hx-ul class="wtm-rows">
		{#each list as ticket (ticket.id)}
			<hx-li data-state={ticket.state}
				><hx-strong>{ticket.title}</hx-strong><hx-span>{line(ticket)}</hx-span></hx-li
			>
		{/each}
	</hx-ul>
{/snippet}

{#snippet notes()}
	{#each [['Not clear yet', map.unclear], ['Left out', map.leftOut]] as const as [heading, items]}
		{#if items?.length}
			<hx-h4>{heading}</hx-h4>
			<hx-ul>
				{#each items as item (item)}<hx-li>{item}</hx-li>{/each}
			</hx-ul>
		{/if}
	{/each}
{/snippet}

{#snippet button(label: string, run: (() => void) | undefined, primary = false)}
	<hx-button
		type="button"
		class={primary ? 'btn pri' : 'btn'}
		disabled={!run}
		onclick={() => run?.()}>{label}</hx-button
	>
{/snippet}

<hx-section class="wtm" data-part="WayfinderMap" data-state={map.state} aria-label="Wayfinder map">
	{#if map.state === 'offer'}
		<hx-h3>This looks too big for one session</hx-h3>
		<hx-p
			>Wayfinder can split it into small questions first. Agents answer what they can, you decide
			the rest, and then the building starts.</hx-p
		>
		<hx-div class="wtm-actions"
			>{@render button('Start a Wayfinder map', onStart, true)}{@render button(
				'Start without a map',
				onSkip
			)}</hx-div
		>
	{:else if map.state === 'drawing'}
		<EmptyMessage kind="loading" text="Drawing the map" />
	{:else if map.state === 'draft'}
		<hx-h3>Wayfinder map</hx-h3>
		<hx-h4>Where this ends</hx-h4>
		<hx-p>{map.destination || 'Not recorded'}</hx-p>
		<hx-h4>{tickets.length} tickets to get there</hx-h4>
		{@render rows(tickets)}
		{@render notes()}
		<hx-div class="wtm-actions"
			>{@render button('Approve the map', onApprove, true)}{@render button(
				'Ask for changes',
				onAskChanges
			)}</hx-div
		>
	{:else}
		<hx-header class="wtm-head">
			<hx-h3>Wayfinder map</hx-h3>
			<hx-span>{done} of {tickets.length} done</hx-span>
		</hx-header>
		<hx-div class="wtm-bar" role="img" aria-label={`${done} of ${tickets.length} tickets done`}>
			{#each tickets as ticket (ticket.id)}<hx-i data-state={ticket.state}></hx-i>{/each}
		</hx-div>
		{#each tickets.filter((ticket) => ticket.state === 'you') as ticket (ticket.id)}
			<hx-div class="wtm-question">
				<StatusLabel state="needs-you" label="Needs you" />
				<hx-strong>{ticket.question ?? ticket.title}</hx-strong>
				<ChoiceList
					choices={(ticket.choices ?? []).map((option, index) => ({ number: index + 1, option }))}
					busy={!onAnswer}
					onpick={(choice) => onAnswer?.(ticket.id, choice)}
				/>
			</hx-div>
		{/each}
		{#each groups as group (group.heading)}
			<hx-h4>{group.heading}</hx-h4>
			{@render rows(group.rows)}
		{/each}
		<hx-details>
			<hx-summary>Where this ends, and what is left out</hx-summary>
			<hx-p>{map.destination || 'Not recorded'}</hx-p>
			{@render notes()}
		</hx-details>
		<hx-div class="wtm-actions">{@render button('Ask for changes', onAskChanges)}</hx-div>
	{/if}
</hx-section>
