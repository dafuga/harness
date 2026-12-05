<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_ycw5bcmp23 -->
<script lang="ts">
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';
	import type { HubScope } from '../../../lib/projects-sessions/hub-home/hubScope.types';
	import { waitAge } from '$reports/lib/projects-sessions/hub-home/waitAge';
	import HubAreaTag from './HubAreaTag.svelte';
	import { boardCardTime, boardComputerName, boardModel, boardTitle } from './hubHomeBoardText';
	import { waitingLine } from './hubHomeWaiting';
	import type { BoardViewCard } from './hubHomeBoardView.types';

	let {
		card,
		now,
		show,
		position,
		scope
	}: {
		card: BoardViewCard;
		now: number;
		show: (key: string, trigger: HTMLElement) => void;
		position?: { index: number; total: number };
		scope?: HubScope;
	} = $props();
	const title = $derived(boardTitle(card.row.title));
	const model = $derived(boardModel(card.row.model));
	const planned = $derived(
		[model, boardComputerName(card.row.computer)].filter((value): value is string => Boolean(value))
	);
</script>

<hx-li
	class="hb-card"
	data-needs={card.ask ? true : undefined}
	data-column={card.column}
	data-board-key={position ? card.row.key : undefined}
	aria-posinset={position?.index}
	aria-setsize={position?.total}
>
	<hx-div class="hb-card-top">
		<hx-span class="hb-project">{card.project}</hx-span>
		{#if scope}<HubAreaTag area={card.area ?? 'work'} {scope} />{/if}
		{#if card.ask}<hx-span class="hb-age">· waiting {waitAge(card.ask.since, now)}</hx-span>{/if}
		<hx-span class="hb-time">{boardCardTime(card, now)}</hx-span>
		{#if card.ask && card.priority === 'urgent'}<hx-span class="hb-urgent">Urgent</hx-span>{/if}
	</hx-div>
	<hx-button
		id={card.ask ? `hh-ask-${card.row.itemId}` : undefined}
		type="button"
		class={card.ask ? 'hb-open hh-needs-talk' : 'hb-open'}
		aria-haspopup="dialog"
		aria-label={card.ask ? `Answer ${title}` : undefined}
		onclick={(event) => show(card.row.key, event.currentTarget)}>{title}</hx-button
	>
	{#if card.ask}
		<hx-span class="hb-line hb-question"><LinkifiedText text={card.ask.question} /></hx-span>
	{:else if card.column === 'waiting'}
		<hx-p class="hb-reason"
			><hx-span class="hb-mark" aria-hidden="true"></hx-span><hx-span class="hb-line"
				><LinkifiedText text={waitingLine(card)} /></hx-span
			></hx-p
		>
	{:else if card.column === 'done'}
		{#if card.pr}<hx-p class="hb-merged"
				>{card.pr.merged ? '✓ Merged' : 'Pull request'}
				<hx-a class="hb-pr" href={card.pr.url} target="_blank" rel="noreferrer noopener external"
					>PR #{card.pr.number}</hx-a
				></hx-p
			>{:else}<hx-p class="hb-note">✓ Done</hx-p>{/if}
	{:else if planned.length}
		<hx-ul class="hb-tags" aria-label="Model and computer">
			{#each planned as value (value)}<hx-li class="hb-tag">{value}</hx-li>{/each}
		</hx-ul>
	{:else}<hx-p class="hb-note">Not scheduled</hx-p>{/if}
</hx-li>
