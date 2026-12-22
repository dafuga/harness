<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import DetailList from '$reports/components/shared-primitives/DetailList.svelte';
	import LoadMeter from '../../built/components/shared-primitives/LoadMeter.svelte';
	import ComputerModeButtons from './ComputerModeButtons.svelte';
	import ComputerRuns from './ComputerRuns.svelte';
	import {
		cardSubtitle,
		computerRunRows,
		diskDetailLine,
		formatLastSeen,
		idleCopy,
		memoryDetailLine
	} from './computerCardView';
	import type { ComputerDetailPanelProps } from './ComputersPage.types';
	import type { ComputerCard } from '../../lib/factories/ComputersFactory.types';

	let {
		card,
		controllable,
		onClose,
		pendingComputerId,
		pendingAction,
		onModeIntent
	}: ComputerDetailPanelProps = $props();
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
	const detailRows = (card: ComputerCard) => [
		...(card.system ? [{ key: 'System', value: card.system }] : []),
		{ key: 'Last seen', value: card.seenLabel || formatLastSeen(card.lastSeenAt) },
		...(card.reasons?.length ? [{ key: 'Notes', value: card.reasons.join(' · ') }] : [])
	];
</script>

<hx-aside class="hx-panel" aria-label={`Details for ${card.id}`} data-computer-panel={card.id}>
	<hx-div class="hx-panel-head">
		<hx-div>
			<hx-h2>{card.id}</hx-h2>
			<hx-p class="hx-muted">{cardSubtitle(card)}</hx-p>
		</hx-div>
		<hx-button type="button" class="hx-btn" onclick={() => onClose()}>Close</hx-button>
	</hx-div>
	<hx-div class="hx-pill-row">
		<hx-span class="hx-pill" data-status={card.status}>{card.statusLabel}</hx-span>
	</hx-div>
	{#if controllable}<hx-div class="hx-actions">
			<ComputerModeButtons {card} {pendingComputerId} {pendingAction} {onModeIntent} />
		</hx-div>{/if}
	{#if card.online}
		<hx-div class="hx-loads">
			<LoadMeter
				cpu={card.load.cpu}
				memory={card.load.memory}
				disk={card.load.disk}
				memoryDetail={memoryDetailLine(card)}
				diskDetail={diskDetailLine(card)}
				offline={false}
				label={`${card.id} load details`}
			/>
		</hx-div>
		{#if card.status === 'online'}
			<DetailList rows={modeHelp} rowKey={(r) => r.key} grouped={false} className="hx-box">
				{#snippet label(r)}{r.key}{/snippet}
				{#snippet children(r)}{r.value}{/snippet}
			</DetailList>
		{/if}
	{:else}<hx-p class="hx-muted">{idleCopy(card)}</hx-p>{/if}
	{#if computerRunRows(card).length > 0}
		<hx-div class="hx-box-list">
			<ComputerRuns rows={computerRunRows(card)} />
		</hx-div>
	{/if}
	<DetailList rows={detailRows(card)} rowKey={(r) => r.key} grouped={false} className="hx-box">
		{#snippet label(r)}{r.key}{/snippet}
		{#snippet children(r)}{r.value}{/snippet}
	</DetailList>
</hx-aside>
