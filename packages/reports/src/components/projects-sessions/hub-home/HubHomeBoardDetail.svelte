<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_ycw5bdtl23 -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { deliveryReviewKind } from '../../../../../../src/utils/projects-sessions/trackerDeliveryReview';
	import Modal from '$reports/components/Modal.svelte';
	import Pill from '$reports/components/explorer-ui/explorer-kit/Pill.svelte';
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';
	import { waitAge } from '$reports/lib/projects-sessions/hub-home/waitAge';
	import type { HomeChatReceipt } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { browserViewerUrl } from '../../../lib/projects-sessions/hub-home/homeOpenAsks';
	import HubHomeAsk from './HubHomeAsk.svelte';
	import { homeCosChat } from './hubHomeChatContext.svelte';
	import { boardColumns } from './hubHomeBoardView';
	import { boardComputerName, boardModel, boardTime, boardTitle } from './hubHomeBoardText';
	import { workNow } from './hubHomeLive';
	import { waitingLine, waitingReason } from './hubHomeWaiting';
	import type { BoardViewCard } from './hubHomeBoardView.types';
	import type { SendHomeChat } from './hubHomeView.types';

	let {
		card,
		now,
		send,
		receipt,
		close,
		askChief
	}: {
		card: BoardViewCard;
		now: number;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
		close: () => void;
		askChief: (itemId: string) => void;
	} = $props();
	const chat = homeCosChat();
	// Keep the answer grid in place when the synthetic card gains work metadata.
	const initial = untrack(() => card);
	const display = $derived(initial.ask && card.ask?.itemId === initial.ask.itemId ? initial : card);
	const title = $derived(boardTitle(display.row.title));
	const waiting = $derived(display.column === 'waiting' ? waitingLine(display) : null);
	/** A waiting task's full reason follows the short line, without repeating it. */
	const why = $derived.by(() => {
		const full = workNow(card.row);
		if (!waiting) return full;
		const reason = waitingReason(full);
		return reason && !waiting.endsWith(reason) ? reason : null;
	});
	const state = $derived(boardColumns.find((column) => column.id === display.column)?.label ?? '');
	const facts = $derived(
		[
			['Agent', display.row.owner],
			['Computer', boardComputerName(display.row.computer)],
			['Model', boardModel(display.row.model)],
			['Task type', display.row.taskType],
			['Started', display.row.startedAt && boardTime(display.row.startedAt, now)],
			[display.column === 'progress' ? 'ETA' : 'Due', display.due && boardTime(display.due, now)],
			['Task', display.row.itemId]
		].filter((fact): fact is [string, string] => Boolean(fact[1]))
	);
</script>

{#if card.ask?.attachments?.length && deliveryReviewKind(card.ask.question)}
	<HubHomeAsk ask={card.ask} {send} {receipt} closeReview={close} />
{:else}
	<Modal isOpen clampTitle {title} summary={display.project} variant="section" onClose={close}>
		<hx-div class="hb-detail" data-harness-component="board-detail">
			<hx-div class="hb-detail-state">
				{#if card.ask}<Pill tone="hh-tone po-state po-needs-you" state="needs-you"
						><hx-span class="po-mark" aria-hidden="true"></hx-span>Needs you</Pill
					>
					<hx-span class="hb-sub">waiting {waitAge(card.ask.since, now)}</hx-span>
				{:else}<hx-span class="hb-tag">{state}</hx-span>{/if}
			</hx-div>
			{#if waiting}<hx-p class="hb-waiting-on"><LinkifiedText text={waiting} /></hx-p>{/if}
			{#if title !== display.row.title}<hx-p class="hb-why"
					><LinkifiedText text={display.row.title} /></hx-p
				>{/if}
			<hx-ul class="hb-facts">
				{#each facts as [label, value] (label)}
					<hx-li><hx-span class="hb-label">{label}</hx-span><hx-span>{value}</hx-span></hx-li>
				{/each}
			</hx-ul>
			{#if card.ask}
				<HubHomeAsk
					ask={card.ask}
					{send}
					{receipt}
					viewerUrl={browserViewerUrl(card.ask.question)}
				/>
			{:else if why}<hx-p class="hb-why"><LinkifiedText text={why} /></hx-p>{/if}
			<hx-div class="hb-detail-actions">
				<hx-button
					type="button"
					class="po-action"
					aria-haspopup="dialog"
					onclick={(event) => {
						if (card.ask) askChief(display.row.itemId);
						else
							chat?.open(event.currentTarget, { id: display.row.itemId, title: display.row.title });
					}}>Open chat</hx-button
				>
				{#if card.pr}<hx-a
						class="po-action"
						href={card.pr.url}
						target="_blank"
						rel="noreferrer noopener external">View PR #{card.pr.number}</hx-a
					>{/if}
			</hx-div>
			{#if card.notes?.length}
				<hx-h3 class="hb-label">Latest notes</hx-h3>
				<hx-ul class="hb-notes">
					{#each card.notes as note, index (`${note.at}:${index}`)}
						<hx-li
							><hx-span class="hb-sub">{boardTime(note.at, now)}</hx-span><hx-span
								><LinkifiedText text={note.text} /></hx-span
							></hx-li
						>
					{/each}
				</hx-ul>
			{/if}
		</hx-div>
	</Modal>
{/if}
