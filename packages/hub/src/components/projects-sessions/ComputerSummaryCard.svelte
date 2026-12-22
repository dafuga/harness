<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import LoadMeter from '../../built/components/shared-primitives/LoadMeter.svelte';
	import ComputerModeButtons from './ComputerModeButtons.svelte';
	import ComputerRuns from './ComputerRuns.svelte';
	import {
		cardSubtitle,
		computerRunRows,
		diskDetailLine,
		idleCopy,
		memoryDetailLine
	} from './computerCardView';
	import type { ComputerSummaryCardProps } from './ComputersPage.types';

	let {
		card,
		selected,
		controllable,
		onSelect,
		pendingComputerId,
		pendingAction,
		onModeIntent
	}: ComputerSummaryCardProps = $props();
	const rows = $derived(computerRunRows(card));
</script>

<hx-section
	class={selected ? 'hx-card is-sel' : 'hx-card'}
	data-computer-id={card.id}
	data-status={card.status}
>
	<hx-div class="hx-sec">
		<hx-div class="hx-title-col">
			<hx-button
				type="button"
				class="hx-title-btn"
				onclick={() => onSelect(selected ? null : card.id)}
			>
				<hx-h2>{card.id}</hx-h2>
			</hx-button>
			<hx-p class="hx-muted">{cardSubtitle(card)}</hx-p>
		</hx-div>
		<hx-span class="hx-pill" data-status={card.status}>{card.statusLabel}</hx-span>
	</hx-div>
	{#if card.online}
		<hx-div class="hx-loads">
			<LoadMeter
				cpu={card.load.cpu}
				memory={card.load.memory}
				disk={card.load.disk}
				memoryDetail={memoryDetailLine(card)}
				diskDetail={diskDetailLine(card)}
				offline={false}
				label={`${card.id} load`}
			/>
		</hx-div>
		{#if rows.length > 0}
			<hx-div class="hx-runs">
				<ComputerRuns rows={rows.slice(0, 4)} />
			</hx-div>
		{:else}
			<hx-p class="hx-muted hx-ldx">{idleCopy(card)}</hx-p>
		{/if}
		<hx-div class="hx-cft">
			<hx-span class="hx-muted hx-slot">{card.slotLine}</hx-span>
			{#if rows.length > 4}
				<hx-button type="button" class="hx-lnk" onclick={() => onSelect(card.id)}
					>Show all {rows.length}</hx-button
				>
			{/if}
			{#if controllable}<hx-div class="hx-actions">
					<ComputerModeButtons {card} {pendingComputerId} {pendingAction} {onModeIntent} />
				</hx-div>{/if}
		</hx-div>
	{:else}
		<hx-p class="hx-muted hx-ldx">{idleCopy(card)}</hx-p>
	{/if}
</hx-section>
