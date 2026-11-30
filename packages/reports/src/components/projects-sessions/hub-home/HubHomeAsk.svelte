<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_5hn7c2wq8d -->
<!-- @harness-uid u_gnhmm7tirz -->
<script lang="ts">
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { deliveryReviewKind } from '../../../../../../src/utils/projects-sessions/trackerDeliveryReview';
	import ViewSpecModal from '../../explorer-ui/explorer-kit/ViewSpecModal.svelte';
	import DeliveryReviewActions from '../DeliveryReviewActions.svelte';
	import type { Snippet } from 'svelte';
	import type {
		HomeChatInput,
		HomeChatReceipt,
		HomeChatStatus,
		HomeOpenAsk
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { SendHomeChat } from './hubHomeView.types';
	import HubHomeChoices from './HubHomeChoices.svelte';
	import ViewSpecButtons from '$reports/components/explorer-ui/explorer-kit/ViewSpecButtons.svelte';
	import { hubSpecDocuments } from './hubSpecDocument';
	import { askChoiceKey, askKey, homeCosChat } from './hubHomeChatContext.svelte';

	let {
		ask,
		send,
		receipt,
		submitted,
		present,
		kicker,
		viewerUrl,
		closeReview
	}: {
		ask: HomeOpenAsk;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
		submitted?: (message: HomeChatInput, receipt: HomeChatReceipt) => void;
		/** A Home row presents its dialogs beside the list. */
		present?: (content: Snippet | null) => void;
		/** Heads the question where the agent is already named, as in the agents dock. */
		kicker?: string;
		/** Replaces the viewer address in the question with a top-level action in the item detail. */
		viewerUrl?: string;
		closeReview?: () => void;
	} = $props();
	const questionText = $derived(
		viewerUrl ? ask.question.replace(viewerUrl, '').trim() || ask.title : ask.question
	);
	const load = hubSpecDocuments();
	const reviewKind = $derived(deliveryReviewKind(ask.question));
	const review = $derived(
		ask.attachments?.find(({ kind }) =>
			reviewKind === 'design' ? kind === 'design' : reviewKind === 'plan' && kind === 'doc'
		)
	);
	let showingReview = $state(false);
	const votes = new SvelteMap<number, boolean>();
	function hideReview() {
		showingReview = false;
		votes.clear();
		closeReview?.();
	}
	const feedback: Record<HomeChatStatus | 'sending', string> = {
		sending: 'Sending answer…',
		queued: 'Answer queued',
		sent: 'Answer sent',
		refused: 'Answer not sent. Check the latest question and try again.',
		unconfirmed: 'Tracker did not confirm the answer. Check Tracker before retrying.'
	};
	const chat = homeCosChat();
	const version = $derived(askKey(ask));
	const shared = $derived(chat?.answers.get(version));
	const selected = $derived(shared?.message.option === undefined ? undefined : shared.message.text);
	let submission = $state<{ version: string; phase: keyof typeof feedback } | null>(null);
	const phase = $derived(submission?.version === version ? submission.phase : null);
	const busy = $derived(phase === 'sending' || phase === 'queued' || Boolean(shared));
	const open = $derived(!shared?.dismissed && (phase !== 'sent' || Boolean(present && shared)));
	const feedbackText = $derived(shared?.status ?? (phase ? feedback[phase] : null));

	function approveReview() {
		const option = ask.options[0];
		if (option?.label === 'Approve')
			void answerWith(option.label, { number: 1, confirmed: false, effect: option.effect });
	}

	async function answerWith(
		text: string,
		tap?: { number: number; confirmed: boolean; effect: string },
		reviewScreenshot?: string
	) {
		if (!text.trim() || busy) return;
		const message: HomeChatInput = {
			id: crypto.randomUUID(),
			agentId: ask.agentId,
			itemId: ask.itemId,
			kind: 'answer',
			question: ask.question,
			text: text.trim(),
			...(reviewScreenshot && { reviewScreenshot }),
			...(tap && {
				option: tap.number,
				choice: {
					effect: tap.effect,
					since: ask.since,
					...(ask.confirm && { confirm: ask.confirm })
				},
				...(tap.confirmed && { confirmed: true as const })
			})
		};
		const question = ask;
		const reviewed = version;
		report(question, message, 'sending');
		try {
			const result = await send(message);
			if (version !== reviewed) {
				chat?.answers.delete(reviewed);
				return;
			}
			submitted?.(message, result);
			await settle(question, message, result);
		} catch {
			if (version === reviewed) report(question, message, 'unconfirmed');
			else chat?.answers.delete(reviewed);
		}
	}

	function report(
		question: HomeOpenAsk,
		message: HomeChatInput,
		next: keyof typeof feedback,
		dismissed = false
	) {
		const key = askKey(question);
		submission = { version: key, phase: next };
		if (next === 'refused' || next === 'unconfirmed') chat?.answers.delete(key);
		else
			chat?.answers.set(key, {
				ask: question,
				status: `${feedback[next]} · ${message.text}`,
				message,
				dismissed
			});
	}

	async function settle(question: HomeOpenAsk, message: HomeChatInput, result: HomeChatReceipt) {
		const reviewed = askKey(question);
		report(question, message, result.status);
		for (let attempt = 0; attempt < 15 && result.status === 'queued'; attempt++) {
			await new Promise((done) => setTimeout(done, 2000));
			if (version !== reviewed) {
				chat?.answers.delete(reviewed);
				return;
			}
			result = await receipt(result.id).catch(() => result);
			if (version !== reviewed) {
				chat?.answers.delete(reviewed);
				return;
			}
			report(question, message, result.status);
		}
		if (result.status === 'queued') report(question, message, 'unconfirmed');
		if (result.status === 'sent') {
			await new Promise((done) => setTimeout(done, 900));
			if (version === reviewed) {
				report(question, message, 'sent', true);
				if (review) hideReview();
			}
		}
	}
</script>

{#snippet choices(done?: () => void)}
	{#key askChoiceKey(ask)}
		<HubHomeChoices
			agent={ask}
			{busy}
			{selected}
			{present}
			onpick={({ number, option }, confirmed) => {
				done?.();
				void answerWith(option.label, { number, confirmed, effect: option.effect });
			}}
			onother={(text) => {
				done?.();
				void answerWith(text);
			}}
		/>
	{/key}
{/snippet}

{#if review && (closeReview || showingReview)}
	<ViewSpecModal attachment={review} question={ask.title} {load} {votes} onclose={hideReview}>
		{#snippet answers()}
			<DeliveryReviewActions
				{busy}
				{votes}
				feedback={feedbackText}
				onapprove={approveReview}
				onsubmit={(text, screenshot) => void answerWith(text, undefined, screenshot)}
			/>
		{/snippet}
	</ViewSpecModal>
{:else if open && review}
	<hx-button type="button" class="view-spec-button" onclick={() => (showingReview = true)}
		>Review {reviewKind}</hx-button
	>
{:else if open}
	{#if present}
		{@render choices()}
	{:else}
		<hx-section class="hh-ask" aria-label={`${ask.agentName} needs you`}>
			{#if kicker}
				<hx-p class="hh-ask-kicker">{kicker}</hx-p>
				<hx-p class="hh-ask-question"
					><hx-strong><LinkifiedText text={questionText} /></hx-strong></hx-p
				>
			{:else}
				<hx-p class="hh-ask-question"
					><hx-strong>{ask.agentName}</hx-strong> · <LinkifiedText text={questionText} /></hx-p
				>
			{/if}
			{#if viewerUrl}
				<hx-a class="po-action" href={viewerUrl} target="_blank" rel="noopener noreferrer"
					>Continue to browser viewer</hx-a
				>
			{/if}
			{#if ask.attachments?.length}
				<ViewSpecButtons attachments={ask.attachments} question={ask.question} {load}>
					{#snippet answers(close: () => void)}
						{@render choices(close)}
					{/snippet}
				</ViewSpecButtons>
			{/if}
			{@render choices()}
		</hx-section>
	{/if}
{/if}
{#if feedbackText}
	<hx-p class="po-sessions hh-answer-feedback" role="status">{ask.agentName}: {feedbackText}</hx-p>
{/if}
