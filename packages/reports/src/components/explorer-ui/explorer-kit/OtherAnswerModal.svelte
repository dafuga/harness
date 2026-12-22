<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_f6xsfq2f7u -->
<script lang="ts">
	import LinkifiedText from '../../shared-primitives/LinkifiedText.svelte';
	import SpeakButton from '../../shared-primitives/SpeakButton.svelte';
	import { appendDictationText } from '../../../lib/projects-sessions/speechDictation';
	import Modal from '../../shared-primitives/Modal.svelte';

	let {
		question,
		maxlength,
		confirm,
		busy = false,
		onsend,
		onclose
	}: {
		question: string;
		maxlength: number;
		/** Deploy, money or secret: the written answer is shown again and confirmed before it is sent. */
		confirm?: string;
		busy?: boolean;
		/** Called with the trimmed answer and whether its confirm step was done; the modal closes first. */
		onsend: (text: string, confirmed: boolean) => void;
		onclose: () => void;
	} = $props();
	let text = $state('');
	let confirming = $state(false);
	let dictationStatus = $state('');

	function send() {
		const answer = text.trim();
		if (!answer || busy) return;
		if (confirm && !confirming) {
			confirming = true;
			return;
		}
		const confirmed = Boolean(confirm);
		onclose();
		onsend(answer, confirmed);
	}

	/** The confirm step replaces the field, so focus moves to its safe choice. */
	function takeFocus(element: HTMLElement) {
		element.focus();
	}
</script>

<Modal isOpen title="Other answer" variant="text" onClose={onclose}>
	<hx-div class="other-answer">
		<hx-p class="other-answer-question"><LinkifiedText text={question} /></hx-p>
		{#if confirming && confirm}
			<hx-div
				class="other-answer-confirm"
				role="group"
				aria-label={`Confirm this ${confirm} answer`}
			>
				<hx-p>This is a <hx-strong>{confirm}</hx-strong> decision. Send this answer?</hx-p>
				<hx-blockquote class="other-answer-written">{text.trim()}</hx-blockquote>
				<hx-div class="other-answer-actions">
					<hx-button
						type="button"
						class="other-answer-cancel"
						onclick={() => (confirming = false)}
						{@attach takeFocus}>Edit</hx-button
					>
					<hx-button type="button" class="other-answer-send" disabled={busy} onclick={send}
						>Confirm answer</hx-button
					>
				</hx-div>
			</hx-div>
		{:else}
			<hx-textarea
				class="other-answer-field"
				aria-label="Your answer"
				placeholder="Write your answer…"
				rows="6"
				{maxlength}
				autofocus={true}
				value={text}
				oninput={(event: Event) => (text = (event.currentTarget as HTMLTextAreaElement).value)}
			></hx-textarea>
			<hx-div class="other-answer-actions">
				<SpeakButton
					disabled={busy}
					label="Dictate answer"
					onTranscript={(spoken) => {
						text = appendDictationText(text, spoken).slice(0, maxlength);
					}}
					onStatus={(message) => (dictationStatus = message)}
				/>
				<hx-button type="button" class="other-answer-cancel" onclick={onclose}>Cancel</hx-button>
				<hx-button
					type="button"
					class="other-answer-send"
					disabled={busy || !text.trim()}
					onclick={send}>Send answer</hx-button
				>
			</hx-div>
			{#if dictationStatus}<hx-p class="other-answer-question" role="status">{dictationStatus}</hx-p
				>{/if}
		{/if}
	</hx-div>
</Modal>

<style>
	:global(.other-answer) {
		display: grid;
		gap: var(--hx-space-12);
		padding: var(--hx-space-16);
	}
	:global(.other-answer-question) {
		margin: 0;
		overflow-wrap: anywhere;
	}
	:global(.other-answer-confirm) {
		display: grid;
		gap: var(--hx-space-12);
	}
	:global(.other-answer-confirm p) {
		margin: 0;
	}
	:global(.other-answer .other-answer-written) {
		margin: 0;
		padding: var(--hx-space-10);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-background);
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	:global(.other-answer .other-answer-field) {
		box-sizing: border-box;
		width: 100%;
		resize: vertical;
		padding: var(--hx-space-10);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		/* 16px keeps iOS from zooming the page when the field takes focus. */
		font: inherit;
		font-size: var(--hx-type-size-base);
	}
	:global(.other-answer-actions) {
		display: flex;
		justify-content: flex-end;
		gap: var(--hx-space-8);
	}
	:global(.other-answer-actions button) {
		min-height: var(--hx-space-40);
		padding: var(--hx-space-8) var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-compact);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		cursor: pointer;
	}
	:global(.other-answer-actions button.other-answer-send) {
		border-color: var(--hx-color-primary);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	:global(.other-answer-actions button:disabled) {
		opacity: var(--hx-opacity-half);
		cursor: default;
	}
</style>
