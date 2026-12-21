<!-- @harness-uid u_compcard1 -->
<script lang="ts">
	import LoadMeter from './LoadMeter.svelte';
	import ComputerRunRow from './ComputerRunRow.svelte';
	import ComputerModeActions from './ComputerModeActions.svelte';
	import type {
		ComputerCard,
		ComputerModeAction
	} from '../../../lib/factories/ComputersFactory.types';
	import {
		cardSubtitle,
		computerRunRows,
		diskDetailLine,
		idleCopy,
		memoryDetailLine
	} from '../../pages/HubComputersPage.examples';

	let {
		card,
		selected = false,
		canShowActions = false,
		pendingComputerId = null,
		pendingAction = null,
		onSelect,
		onModeIntent
	}: {
		card: ComputerCard;
		selected?: boolean;
		canShowActions?: boolean;
		pendingComputerId?: string | null;
		pendingAction?: ComputerModeAction | null;
		onSelect: () => void;
		onModeIntent?: (computer: ComputerCard, action: ComputerModeAction) => void;
	} = $props();

	const rows = $derived(computerRunRows(card));
</script>

<section
	class="hx-card"
	class:is-sel={selected}
	data-computer-id={card.id}
	data-status={card.status}
>
	<div class="hx-sec">
		<div class="hx-title-col">
			<button type="button" class="hx-title-btn" onclick={onSelect}>
				<h2>{card.id}</h2>
			</button>
			<p class="hx-muted">{cardSubtitle(card)}</p>
		</div>
		<span class="hx-pill" data-status={card.status}>{card.statusLabel}</span>
	</div>
	{#if card.online}
		<div class="hx-loads">
			<LoadMeter
				cpu={card.load.cpu}
				memory={card.load.memory}
				disk={card.load.disk}
				memoryDetail={memoryDetailLine(card)}
				diskDetail={diskDetailLine(card)}
				offline={false}
				label={`${card.id} load`}
			/>
		</div>
		{#if rows.length > 0}
			<div class="hx-runs">
				{#each rows.slice(0, 4) as run (run.key)}<ComputerRunRow {run} />{/each}
			</div>
		{:else}
			<p class="hx-muted hx-ldx">{idleCopy(card)}</p>
		{/if}
		<div class="hx-cft">
			<span class="hx-muted hx-slot">{card.slotLine}</span>
			{#if rows.length > 4}
				<button type="button" class="hx-lnk" onclick={onSelect}>Show all {rows.length}</button>
			{/if}
			{#if canShowActions}
				<ComputerModeActions {card} {pendingComputerId} {pendingAction} {onModeIntent} />
			{/if}
		</div>
	{:else}
		<p class="hx-muted hx-ldx">{idleCopy(card)}</p>
	{/if}
</section>
