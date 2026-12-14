<script lang="ts">
	import type { HubNeedsYouAnswerPageProps } from './HubNeedsYouAnswerPage.types';
	import PageHeading from '../components/PageHeading.svelte';
	import AskAnswerForm from '../components/AskAnswerForm.svelte';

	let {
		ask = null,
		sampleMode = false,
		submitAnswer = () => {}
	}: HubNeedsYouAnswerPageProps = $props();

	let selected = $state<number | null>(null);
	let freeText = $state('');
	let focusFreeText = $state(false);
	let phase = $state<'idle' | 'confirming' | 'sending' | 'sent' | 'failed'>('idle');
	let errorMsg = $state<string | null>(null);
	let resultStatus = $state<'queued' | 'sent' | 'sample' | null>(null);
	let prevItemId = $state<string | null>(ask?.itemId ?? null);

	$effect(() => {
		const nextId = ask?.itemId ?? null;
		if (nextId !== prevItemId) {
			prevItemId = nextId;
			selected = null;
			freeText = '';
			focusFreeText = false;
			phase = 'idle';
			errorMsg = null;
			resultStatus = null;
		}
	});

	const selectedOption = $derived(selected !== null ? (ask?.options?.[selected] ?? null) : null);
	const isRequestChanges = $derived(selectedOption?.label === 'Request changes');

	function clearFailedState() {
		if (phase === 'failed' || phase === 'confirming') {
			phase = 'idle';
			errorMsg = null;
		}
	}

	function handleSelect(index: number) {
		if (phase === 'sending' || phase === 'sent') return;
		if (index === null || index < 0) {
			selected = null;
			focusFreeText = true;
		} else {
			selected = index;
			freeText = '';
			focusFreeText = false;
		}
		clearFailedState();
	}

	function handleFreeTextChange(text: string) {
		if (phase === 'sending' || phase === 'sent') return;
		freeText = text;
		clearFailedState();
	}

	function handleSubmit() {
		if (!ask || phase === 'sending' || phase === 'sent') return;
		const trimmed = freeText.trim();
		if ((selected === null && !trimmed) || (isRequestChanges && !trimmed)) return;
		if (ask.confirm) {
			phase = 'confirming';
			errorMsg = null;
			return;
		}
		void performSubmit(false);
	}

	function handleConfirm() {
		if (!ask || phase !== 'confirming') return;
		void performSubmit(true);
	}

	function handleCancelConfirm() {
		if (phase !== 'confirming') return;
		phase = 'idle';
	}

	function buildPayload(itemId: string, trimmed: string, confirmed: boolean) {
		const confirmPart = confirmed ? { confirmed: true as const } : {};
		if (isRequestChanges) {
			return { itemId, text: 'Request changes\n' + trimmed, ...confirmPart };
		}
		if (selected !== null) {
			return { itemId, option: selected, ...confirmPart };
		}
		return { itemId, text: trimmed, ...confirmPart };
	}

	async function performSubmit(confirmed: boolean) {
		if (!ask || phase === 'sending' || phase === 'sent') return;
		phase = 'sending';
		errorMsg = null;
		if (sampleMode) {
			phase = 'sent';
			resultStatus = 'sample';
			return;
		}
		const payload = buildPayload(ask.itemId, freeText.trim(), confirmed);
		try {
			const res = await submitAnswer(payload);
			if (res && (res.status === 'refused' || res.status === 'unconfirmed')) {
				phase = 'failed';
				errorMsg = res.reason || 'Could not send answer';
				return;
			}
			phase = 'sent';
			resultStatus = res?.status === 'queued' ? 'queued' : 'sent';
		} catch (err) {
			phase = 'failed';
			errorMsg = err instanceof Error && err.message ? err.message : 'Could not send answer';
		}
	}
</script>

<main class="ny hub-needs-you-answer-page" data-part="HubNeedsYouAnswerPage" aria-labelledby="ny-title">
	<div class="ny-wrap" data-field="sampleMode">
		<div class="ny-top-row">
			<a id="pg-needs-you" class="ny-back" href="/needs-you">← Needs you</a>
		</div>
		<div class="ny-heading">
			<PageHeading title={ask ? ask.title : 'Question not found'} subtitle="" countLabel="" />
		</div>
		{#if !ask}
			<section class="ny-card ny-empty" aria-label="Question not found">
				<p class="ny-empty-text">It may have been answered already, or the link is wrong.</p>
			</section>
		{:else}
			<section class="ny-card" data-field="ask" aria-label="Decision">
				<AskAnswerForm
					question={ask.question}
					options={ask.options ?? []}
					confirm={ask.confirm ?? null}
					{selected}
					disabled={phase === 'sending' || phase === 'sent'}
					onSelect={handleSelect}
					{freeText}
					onFreeTextChange={handleFreeTextChange}
					{focusFreeText}
					{phase}
					onSubmit={handleSubmit}
					onConfirm={handleConfirm}
					onCancelConfirm={handleCancelConfirm}
				/>
				{#if phase === 'failed' && errorMsg}
					<div class="ny-status ny-status--error" role="alert">
						<p class="ny-status-text">{errorMsg}</p>
						<button type="button" class="ny-retry" data-action="submitAnswer" onclick={handleSubmit}>Try again</button>
					</div>
				{/if}
				{#if phase === 'sent'}
					<div class="ny-status ny-status--sent" role="status">
						<p class="ny-status-text">
							{#if sampleMode || resultStatus === 'sample'}
								Sample mode: nothing was sent.
							{:else if resultStatus === 'queued'}
								Answer queued
							{:else}
								Answer sent
							{/if}
						</p>
						<a class="ny-status-back" href="/needs-you">Back to Needs you</a>
					</div>
				{/if}
			</section>
		{/if}
	</div>
</main>

<style>
	.hub-needs-you-answer-page,
	.hub-needs-you-answer-page .ny-wrap {
		width: 100%;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		color: var(--hx-color-text);
		font-family: inherit;
		box-sizing: border-box;
	}
	.hub-needs-you-answer-page *,
	.hub-needs-you-answer-page *::before,
	.hub-needs-you-answer-page *::after {
		box-sizing: border-box;
	}
	.hub-needs-you-answer-page .ny-top-row {
		display: flex;
		align-items: center;
		justify-content: flex-start;
		margin-bottom: 16px;
	}
	.hub-needs-you-answer-page #pg-needs-you {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 14px;
		font-weight: 500;
		color: var(--hx-color-text-supporting);
		text-decoration: none;
	}
	.hub-needs-you-answer-page #pg-needs-you:hover {
		color: var(--hx-color-primary-ink);
		text-decoration: underline;
	}
	.hub-needs-you-answer-page .ny-heading { margin: 0 0 24px 0; }
	.hub-needs-you-answer-page .ny-card {
		max-width: 960px;
		width: 100%;
		margin: 0;
		background-color: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-border);
		border-radius: 12px;
		padding: 28px;
		box-shadow: 0 1px 3px var(--hx-color-shadow);
	}
	.hub-needs-you-answer-page .ny-empty-text { margin: 0; font-size: 15px; color: var(--hx-color-text-supporting); }
	.hub-needs-you-answer-page .ny-status {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		margin-top: 16px;
		padding: 12px 14px;
		border-radius: 8px;
		border: 1px solid var(--hx-color-border);
		background: var(--hx-color-surface);
		font-size: 14px;
		line-height: 1.45;
	}
	.hub-needs-you-answer-page .ny-status--error { border-color: var(--hx-color-error-line); background: var(--hx-color-error-soft); color: var(--hx-color-error-ink); }
	.hub-needs-you-answer-page .ny-status--sent { border-color: var(--hx-color-success-line); background: var(--hx-color-success-soft); color: var(--hx-color-text); }
	.hub-needs-you-answer-page .ny-status-text { margin: 0; }
	.hub-needs-you-answer-page .ny-status-back { display: inline-flex; align-items: center; font-weight: 600; color: var(--hx-color-primary-ink); text-decoration: underline; }
	.hub-needs-you-answer-page button.ny-retry {
		appearance: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		padding: 8px 16px;
		border-radius: 8px;
		border: 1px solid var(--hx-color-primary-gold-line);
		background: var(--hx-color-primary-gold);
		color: var(--hx-color-primary-gold-ink);
		font-family: inherit;
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
	}
	.hub-needs-you-answer-page button.ny-retry:hover { background: var(--hx-color-primary-gold-hover); }
	@media (max-width: 760px) {
		.hub-needs-you-answer-page a#pg-needs-you,
		.hub-needs-you-answer-page a.ny-status-back {
			min-height: 44px;
			display: inline-flex;
			align-items: center;
			justify-content: flex-start;
			padding-left: 0;
		}
	}
	@media (max-width: 640px) {
		.hub-needs-you-answer-page .ny-heading { margin-bottom: 20px; }
		.hub-needs-you-answer-page .ny-card { padding: 20px 16px; }
	}
</style>
