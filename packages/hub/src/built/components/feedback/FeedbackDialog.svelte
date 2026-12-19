<script lang="ts">
	import type { FeedbackCategory, FeedbackSubmission } from './FeedbackWidget.types';

	let {
		sampleMode = false,
		route = '/',
		viewportWidth = 1440,
		theme = 'dark',
		revision,
		statusMessage = '',
		errorMessage = '',
		onClose,
		onSubmit
	}: {
		sampleMode?: boolean;
		route?: string;
		viewportWidth?: number;
		theme?: 'dark' | 'light';
		revision?: string;
		statusMessage?: string;
		errorMessage?: string;
		onClose?: () => void;
		onSubmit?: (payload: FeedbackSubmission) => void | Promise<void>;
	} = $props();

	let note = $state('');
	let category = $state<FeedbackCategory>('bug');
	let localError = $state('');
	let submitting = $state(false);
	let submitted = $state(false);
	let displayError = $derived(localError || errorMessage);

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (submitting) return;
		submitted = false;
		const trimmed = note.trim();
		if (!trimmed) {
			localError = 'Please enter a short note before sending.';
			return;
		}
		localError = '';
		if (sampleMode) {
			submitted = true;
			return;
		}
		if (!onSubmit) {
			localError = 'Feedback is unavailable.';
			return;
		}
		submitting = true;
		try {
			await onSubmit({ note: trimmed, category, route, viewportWidth, theme, revision });
			note = '';
			submitted = true;
		} catch {
			localError = 'Something went wrong sending feedback. Try again.';
		} finally {
			submitting = false;
		}
	}
</script>

<div class="hx-feedback-backdrop" role="presentation">
	<div class="hx-feedback-sheet" role="dialog" aria-labelledby="hx-feedback-title">
		<header class="hx-feedback-head">
			<div>
				<span class="hx-feedback-pill">Current page · {route}</span>
				<h2 id="hx-feedback-title">Send feedback</h2>
				<p class="hx-feedback-sub">Tell us what happened or what should change.</p>
			</div>
			<button type="button" class="hx-feedback-close" aria-label="Close" onclick={onClose}>×</button
			>
		</header>
		<form class="hx-feedback-body" onsubmit={handleSubmit}>
			<div class="hx-feedback-cats" role="group" aria-label="Feedback category">
				{#each [['bug', 'Bug'], ['design', 'Design'], ['idea', 'Idea']] as const as [val, label] (val)}
					<button
						type="button"
						class="hx-feedback-cat"
						aria-pressed={category === val}
						disabled={submitting}
						onclick={() => {
							category = val;
							submitted = false;
						}}
					>
						{label}
					</button>
				{/each}
			</div>
			<label class="hx-feedback-label" for="hx-feedback-note">Note</label>
			<textarea
				id="hx-feedback-note"
				class="hx-feedback-input"
				bind:value={note}
				oninput={() => (submitted = false)}
				placeholder="Describe what happened or what should change"
				disabled={submitting}
			></textarea>
			{#if sampleMode}
				<p class="hx-feedback-notice" role="status">
					Sample mode: preview only — nothing will be sent.
				</p>
			{:else if submitted}
				<p class="hx-feedback-notice hx-ok" role="status">Feedback sent. Thank you.</p>
			{:else if statusMessage}
				<p class="hx-feedback-notice" role="status">{statusMessage}</p>
			{/if}
			{#if displayError}
				<p class="hx-feedback-notice hx-err" role="alert">{displayError}</p>
			{/if}
			<footer class="hx-feedback-foot">
				<button type="button" class="hx-btn-cancel" onclick={onClose}>Cancel</button>
				<button
					type="submit"
					class="hx-btn-send"
					disabled={submitting || (!sampleMode && !onSubmit)}
				>
					{submitting ? 'Sending…' : 'Send feedback'}
				</button>
			</footer>
		</form>
	</div>
</div>

<style>
	.hx-feedback-backdrop {
		position: fixed;
		inset: 0;
		z-index: var(--hx-layer-overlay);
		display: grid;
		place-items: center;
		padding: var(--hx-space-16);
		background: var(--hx-color-scrim);
	}
	.hx-feedback-sheet {
		width: min(var(--hx-space-96) * 6, 100%);
		border-radius: var(--hx-radius-xlarge);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
		box-shadow: var(--hx-shadow-dialog);
		padding: var(--hx-space-20);
		display: grid;
		gap: var(--hx-space-14);
	}
	.hx-feedback-head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: var(--hx-space-12);
	}
	.hx-feedback-head h2 {
		margin: var(--hx-space-6) 0 0;
		font-size: var(--hx-type-size-xl);
	}
	.hx-feedback-sub {
		margin: var(--hx-space-4) 0 0;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
	}
	.hx-feedback-pill {
		display: inline-flex;
		padding: var(--hx-space-2) var(--hx-space-10);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-chip-grey-text);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
	}
	.hx-feedback-close,
	.hx-feedback-cat,
	.hx-btn-cancel,
	.hx-btn-send {
		min-width: var(--hx-space-44);
		min-height: var(--hx-space-44);
		border-radius: var(--hx-radius-pill);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.hx-feedback-close,
	.hx-btn-cancel {
		padding: 0 var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-surface);
		color: var(--hx-color-text-supporting);
	}
	.hx-btn-send {
		padding: 0 var(--hx-space-18);
		border: 0;
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	.hx-feedback-body,
	.hx-feedback-cats {
		display: grid;
		gap: var(--hx-space-10);
	}
	.hx-feedback-cats {
		grid-auto-flow: column;
		grid-auto-columns: 1fr;
	}
	.hx-feedback-cat {
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-surface);
		color: var(--hx-color-text-muted);
	}
	.hx-feedback-cat[aria-pressed='true'] {
		border-color: var(--hx-color-primary-line);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
	}
	.hx-feedback-label {
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
	}
	.hx-feedback-input {
		min-height: var(--hx-space-96);
		padding: var(--hx-space-12);
		border-radius: var(--hx-radius-control);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
		font-size: var(--hx-type-size-sm);
	}
	.hx-feedback-notice {
		margin: 0;
		padding: var(--hx-space-10) var(--hx-space-12);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-surface);
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-supporting);
	}
	.hx-feedback-notice.hx-ok {
		background: var(--hx-color-success-soft);
		color: var(--hx-color-success);
	}
	.hx-feedback-notice.hx-err {
		background: var(--hx-color-error-soft);
		color: var(--hx-color-error-ink);
	}
	.hx-feedback-foot {
		display: flex;
		justify-content: flex-end;
		gap: var(--hx-space-8);
	}
</style>
