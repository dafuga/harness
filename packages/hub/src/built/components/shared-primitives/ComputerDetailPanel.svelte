<!-- @harness-uid u_compdetail1 -->
<script lang="ts">
	import DetailList from '$reports/components/shared-primitives/DetailList.svelte';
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
		formatLastSeen,
		idleCopy,
		memoryDetailLine
	} from '../../pages/HubComputersPage.examples';

	let {
		card,
		canShowActions = false,
		pendingComputerId = null,
		pendingAction = null,
		onModeIntent,
		onClose
	}: {
		card: ComputerCard;
		canShowActions?: boolean;
		pendingComputerId?: string | null;
		pendingAction?: ComputerModeAction | null;
		onModeIntent?: (computer: ComputerCard, action: ComputerModeAction) => void;
		onClose: () => void;
	} = $props();

	const modeHelp = [
		{
			key: 'Drain',
			value:
				'Lets running work finish and starts nothing new. Use it before a restart or an update.'
		},
		{
			key: 'Pause',
			value:
				'Stops everything now. Agents continue where they were when you resume, and tests start again.'
		}
	];
	const detailRows = $derived([
		...(card.system ? [{ key: 'System', value: card.system }] : []),
		{ key: 'Last seen', value: card.seenLabel || formatLastSeen(card.lastSeenAt) },
		...(card.reasons?.length ? [{ key: 'Notes', value: card.reasons.join(' · ') }] : [])
	]);
	const runs = $derived(computerRunRows(card));
</script>

<aside class="hx-panel" aria-label={`Details for ${card.id}`} data-computer-panel={card.id}>
	<div class="hx-panel-head">
		<div>
			<h2>{card.id}</h2>
			<p class="hx-muted">{cardSubtitle(card)}</p>
		</div>
		<button type="button" class="hx-btn" onclick={onClose}>Close</button>
	</div>
	<div class="hx-pill-row">
		<span class="hx-pill" data-status={card.status}>{card.statusLabel}</span>
	</div>
	{#if canShowActions}
		<ComputerModeActions {card} {pendingComputerId} {pendingAction} {onModeIntent} />
	{/if}
	{#if card.online}
		<div class="hx-loads">
			<LoadMeter
				cpu={card.load.cpu}
				memory={card.load.memory}
				disk={card.load.disk}
				memoryDetail={memoryDetailLine(card)}
				diskDetail={diskDetailLine(card)}
				offline={false}
				label={`${card.id} load details`}
			/>
		</div>
		{#if card.status === 'online'}
			<DetailList rows={modeHelp} rowKey={(r) => r.key} grouped={false} className="hx-box">
				{#snippet label(r)}{r.key}{/snippet}
				{#snippet children(r)}{r.value}{/snippet}
			</DetailList>
		{/if}
	{:else}<p class="hx-muted">{idleCopy(card)}</p>{/if}
	{#if runs.length > 0}
		<div class="hx-box-list">
			{#each runs as run (run.key)}<ComputerRunRow {run} />{/each}
		</div>
	{/if}
	<DetailList rows={detailRows} rowKey={(r) => r.key} grouped={false} className="hx-box">
		{#snippet label(r)}{r.key}{/snippet}
		{#snippet children(r)}{r.value}{/snippet}
	</DetailList>
</aside>
