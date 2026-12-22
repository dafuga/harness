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
		onAnswer,
		onOpenPlan
	}: { map: WayfinderTaskMapData } & WayfinderTaskMapActions = $props();

	const tickets = $derived(map.tickets ?? []);
	const done = $derived(tickets.filter((ticket) => ticket.state === 'done').length);
	const groups = $derived(
		(
			[
				['Working now', 'work'],
				['Waiting', 'wait'],
				['Decided so far', 'done']
			] as const
		)
			.map(([heading, state]) => ({
				heading,
				rows: tickets.filter(
					(ticket) => ticket.state === state || (state === 'wait' && ticket.state === 'ready')
				)
			}))
			.filter((group) => group.rows.length)
	);

	const barOrder = ['done', 'work', 'you', 'wait', 'ready'];
	const bar = $derived(
		tickets.toSorted((a, b) => barOrder.indexOf(a.state) - barOrder.indexOf(b.state))
	);
	const summary = $derived.by(() => {
		const count = (state: WayfinderTicket['state']) =>
			tickets.filter((ticket) => ticket.state === state).length;
		const [working, asking] = [count('work'), count('you')];
		return (
			[
				working && `${working} ${working === 1 ? 'agent' : 'agents'} working`,
				asking && `${asking} ${asking === 1 ? 'question' : 'questions'} for you`
			]
				.filter(Boolean)
				.join(' · ') || (done === tickets.length ? 'Every ticket is done' : '')
		);
	});

	const choicesOf = (ticket: WayfinderTicket) =>
		(ticket.choices ?? []).map(({ label, effect = '', recommended }, index) => ({
			number: index + 1,
			option: { label, effect, ...(recommended && { recommended: true as const }) }
		}));

	function line(ticket: WayfinderTicket): string {
		if (ticket.after?.length && (ticket.state === 'wait' || ticket.state === 'ready'))
			return 'After ' + ticket.after.join(', and ');
		const parts = [ticket.note || ticket.type, ticket.who];
		return (ticket.state === 'work' ? parts.reverse() : parts).filter(Boolean).join(' · ');
	}
</script>

{#snippet rows(list: WayfinderTicket[])}
	<hx-ul class="wtm-rows">
		{#each list as ticket (ticket.id)}
			<hx-li data-state={ticket.state}
				><hx-i class="wtm-icon" aria-hidden="true"></hx-i><hx-div
					><hx-strong>{ticket.title}</hx-strong><hx-span>{line(ticket)}</hx-span></hx-div
				></hx-li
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
			{#each bar as ticket (ticket.id)}<hx-i data-state={ticket.state}></hx-i>{/each}
		</hx-div>
		{#if summary}<hx-p class="wtm-summary">{summary}</hx-p>{/if}
		{#each tickets.filter((ticket) => ticket.state === 'you') as ticket (ticket.id)}
			<hx-div class="wtm-question">
				<StatusLabel state="needs-you" label="Needs you" />
				<hx-strong>{ticket.question ?? ticket.title}</hx-strong>
				<ChoiceList
					choices={choicesOf(ticket)}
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
		<hx-div class="wtm-actions"
			>{#if onOpenPlan}{@render button('Open the plan', onOpenPlan)}{/if}{@render button(
				'Ask for changes',
				onAskChanges
			)}</hx-div
		>
		<hx-p class="wtm-summary"
			>The map and its tickets are GitHub issues, so every agent sees the same one.</hx-p
		>
	{/if}
</hx-section>
