<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_trkinbox06 -->
<script lang="ts">
	import './trackerInboxDetail.css';
	import type {
		InboxDetail,
		InboxReply,
		InboxReview,
		TrackerInboxSource,
		WriteAction
	} from '../../../models/development-tooling/TrackerInbox.types';
	import {
		confirmedWrite,
		flagQuestion,
		writeGate
	} from '../../../lib/development-tooling/tracker-inbox/trackerInbox';
	import {
		writeFailureMessage,
		writeSentMessage
	} from '../../../lib/development-tooling/tracker-inbox/trackerInboxMessages';
	import HtmlArticle from '$shared/shared-primitives/atoms/HtmlArticle.svelte';
	import HtmlBlockquote from '$shared/shared-primitives/atoms/HtmlBlockquote.svelte';
	import HtmlButton from '$shared/shared-primitives/atoms/HtmlButton.svelte';
	import HtmlDiv from '$shared/shared-primitives/atoms/HtmlDiv.svelte';
	import HtmlH2 from '$shared/shared-primitives/atoms/HtmlH2.svelte';
	import HtmlHeader from '$shared/shared-primitives/atoms/HtmlHeader.svelte';
	import HtmlLabel from '$shared/shared-primitives/atoms/HtmlLabel.svelte';
	import HtmlP from '$shared/shared-primitives/atoms/HtmlP.svelte';
	import HtmlSection from '$shared/shared-primitives/atoms/HtmlSection.svelte';
	import HtmlSpan from '$shared/shared-primitives/atoms/HtmlSpan.svelte';
	import HtmlStrong from '$shared/shared-primitives/atoms/HtmlStrong.svelte';
	import HtmlTextarea from '$shared/shared-primitives/atoms/HtmlTextarea.svelte';
	import TrackerInboxRecord from './TrackerInboxRecord.svelte';

	let {
		source,
		id,
		onchanged
	}: { source: TrackerInboxSource; id: string; onchanged: () => Promise<void> } = $props();

	let detail = $state.raw<InboxDetail | null>(null);
	let loadMessage = $state('');
	/** The revision the user last reviewed. Set only when the item is opened or reviewed again. */
	let reviewed = $state.raw<InboxReview | null>(null);
	let action = $state<WriteAction | null>(null);
	let confirming = $state(false);
	let text = $state('');
	let message = $state('');
	let busy = $state(false);

	const gate = $derived(
		action && detail
			? writeGate(action, detail, reviewed ? { revision: reviewed.revision } : null)
			: null
	);
	const question = $derived(flagQuestion(detail?.flag ?? null));

	function fresh(reply: InboxReply<InboxDetail>) {
		detail = reply.value ?? null;
		loadMessage = reply.value ? '' : 'This item is not on the phone copy.';
	}

	/** Opening an item is the review. A refresh after a write does not count as one. */
	async function open(target: string) {
		const reply = await source.detail(target);
		if (target !== id) return;
		fresh(reply);
		reviewed = reply.value ? { itemId: target, revision: reply.value.revision } : null;
		cancel();
		message = '';
	}

	async function refresh() {
		fresh(await source.detail(id));
	}

	function cancel() {
		action = null;
		confirming = false;
	}

	function start(next: WriteAction) {
		action = next;
		confirming = false;
		text = '';
		message = '';
	}

	async function send() {
		if (!detail || !action || !reviewed || busy) return;
		const write = confirmedWrite(
			{ action, id: detail.header.id, text, revision: reviewed.revision },
			true
		);
		if (!write) {
			message = 'Write something short before you confirm.';
			return;
		}
		busy = true;
		try {
			const sent = action;
			const reply = await source.write(write);
			message = reply.value ? writeSentMessage(sent) : writeFailureMessage(reply.code);
			if (reply.value) {
				cancel();
				text = '';
			}
			await onchanged();
			await refresh();
		} finally {
			busy = false;
		}
	}

	$effect(() => {
		void open(id);
	});
</script>

{#if detail}
	<HtmlArticle class="detail" aria-label="Item {detail.header.title}">
		<HtmlHeader>
			<HtmlH2>{detail.header.title}</HtmlH2>
			<HtmlP class="meta"
				>{detail.header.project} · {detail.header.id} · {detail.header.status}</HtmlP
			>
		</HtmlHeader>

		<TrackerInboxRecord {detail} />

		<HtmlSection class="actions" aria-label="Confirm a write">
			<HtmlDiv class="buttons">
				<HtmlButton type="button" onclick={() => start('note')}>Add note</HtmlButton>
				<HtmlButton type="button" onclick={() => start('flag')}>Flag for you</HtmlButton>
				{#if detail.flag?.state === 'open'}
					<HtmlButton type="button" onclick={() => start('answer')}>Answer flag</HtmlButton>
				{/if}
				<HtmlButton type="button" class="quiet" onclick={() => open(id)}>Review again</HtmlButton>
			</HtmlDiv>

			{#if action && gate && !gate.allowed}
				<HtmlP class="meta" role="status">
					{#if gate.reason === 'answered'}
						This flag is already answered. Review the item to see the current state.
					{:else if gate.reason === 'already-open'}
						This item already has an open flag.
					{:else if gate.reason === 'no-flag'}
						There is no flag to answer.
					{:else}
						The item changed since you reviewed it. Review it again before you write.
					{/if}
				</HtmlP>
			{:else if action}
				{#if !confirming}
					<HtmlLabel class="draft">
						<HtmlSpan>{action === 'answer' ? `Your answer to: ${question}` : 'Your text'}</HtmlSpan>
						<HtmlTextarea
							maxlength="512"
							rows="3"
							value={text}
							oninput={(event: Event) =>
								(text = (event.currentTarget as HTMLTextAreaElement).value)}
						></HtmlTextarea>
					</HtmlLabel>
					<HtmlButton
						type="button"
						disabled={text.trim() === ''}
						onclick={() => (confirming = true)}
					>
						Review before sending
					</HtmlButton>
				{:else}
					<HtmlDiv class="confirm" role="group" aria-label="Confirm this write">
						<HtmlP>Send this {action} to <HtmlStrong>{detail.header.title}</HtmlStrong>?</HtmlP>
						<HtmlBlockquote>{text.trim()}</HtmlBlockquote>
						<HtmlDiv class="buttons">
							<HtmlButton type="button" disabled={busy} onclick={send}>Confirm and send</HtmlButton>
							<HtmlButton type="button" class="quiet" onclick={() => (confirming = false)}
								>Edit</HtmlButton
							>
							<HtmlButton type="button" class="quiet" onclick={cancel}>Cancel</HtmlButton>
						</HtmlDiv>
					</HtmlDiv>
				{/if}
			{/if}
			{#if message}<HtmlP class="meta" role="status">{message}</HtmlP>{/if}
		</HtmlSection>
	</HtmlArticle>
{:else if loadMessage}
	<HtmlP class="meta" role="status">{loadMessage}</HtmlP>
{/if}
