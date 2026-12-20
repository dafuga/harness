<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	let {
		value = $bindable(''),
		label,
		placeholder,
		action,
		sending,
		send,
		children,
		screenshot,
		chat = false,
		maxlength,
		disabled = false,
		error,
		status,
		onCancel,
		cancelLabel = 'Cancel'
	}: {
		value: string;
		label: string;
		placeholder?: string;
		action: string;
		sending: boolean;
		send: () => Promise<void> | void;
		screenshot?: {
			name: string;
			status: string;
			blocked: boolean;
			processing: boolean;
			select: (file: File) => void;
			remove: () => void;
		};
		children?: Snippet;
		chat?: boolean;
		maxlength?: number;
		disabled?: boolean;
		error?: string;
		status?: string;
		onCancel?: () => void;
		cancelLabel?: string;
	} = $props();
	let pending = $state(false);
	let localError = $state('');
	const busy = $derived(sending || pending);
	const tooLong = $derived(maxlength !== undefined && value.trim().length > maxlength);
	const canSubmit = $derived(
		!disabled && !screenshot?.blocked && !busy && Boolean(value.trim()) && !tooLong
	);
	const shownError = $derived(error || localError);

	async function submit(event: Event) {
		event.preventDefault();
		if (!canSubmit) return;
		localError = '';
		pending = true;
		try {
			await send();
		} catch {
			localError = 'Message not confirmed. Check the conversation before trying again.';
		} finally {
			pending = false;
		}
	}
	function selectFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (file && !disabled && !busy && screenshot && !screenshot.processing)
			void screenshot.select(file);
	}
	function key(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
			if (event.repeat) event.preventDefault();
			else void submit(event);
		}
	}
</script>

<hx-form
	class:hp-chat-compose={chat}
	data-part="MessageBox"
	data-harness-component="message-box"
	onsubmit={submit}
>
	<hx-textarea
		class:hp-chat-input={chat}
		rows={chat ? 1 : screenshot ? 5 : 3}
		aria-label={label}
		aria-invalid={shownError ? 'true' : undefined}
		placeholder={placeholder ?? label}
		{maxlength}
		disabled={disabled || busy}
		bind:value
		oninput={() => {
			if (localError) localError = '';
		}}
		onkeydown={key}
	></hx-textarea>
	{@render children?.()}
	{#if screenshot}
		<hx-label
			>Marked-up screenshot (optional)
			<hx-input-file
				accept="image/png,image/jpeg,image/webp"
				disabled={disabled || busy || screenshot.processing}
				onchange={selectFile}
			/>
		</hx-label>
		{#if screenshot.name}
			<hx-span>{screenshot.name}</hx-span>
			<hx-button
				class="remove"
				type="button"
				disabled={disabled || busy || screenshot.processing}
				onclick={screenshot.remove}>Remove screenshot</hx-button
			>
		{/if}
		{#if screenshot.status}<hx-p role="status">{screenshot.status}</hx-p>{/if}
	{/if}
	{#if onCancel}
		<hx-button class="hp-msg-cancel" type="button" disabled={disabled || busy} onclick={onCancel}
			>{cancelLabel}</hx-button
		>
	{/if}
	<hx-button class:hp-chat-send={chat} type="submit" disabled={!canSubmit}
		>{busy ? 'Sending…' : action}</hx-button
	>
</hx-form>
{#if shownError}
	<hx-p class="hp-msg-feedback" role="alert">{shownError}</hx-p>
{/if}
{#if status}
	<hx-p class="hp-msg-feedback hp-msg-status" role="status">{status}</hx-p>
{/if}

<style>
	textarea {
		min-width: 0;
		font: inherit;
		color: inherit;
		resize: vertical;
	}
	textarea.hp-chat-input {
		padding-block: var(--hx-space-10);
	}
	form:not(.hp-chat-compose) {
		display: grid;
		gap: var(--hx-space-10);
		margin-block: var(--hx-space-12);
	}
	textarea:not(.hp-chat-input),
	button:not(.hp-chat-send),
	.hp-msg-cancel {
		font: inherit;
		background: var(--hx-color-border);
		color: inherit;
		padding: var(--hx-space-10) var(--hx-space-16);
		border-radius: var(--hx-radius-sheet);
		border: 0;
		min-height: 44px;
	}
	button:not(.hp-chat-send):not(.hp-msg-cancel) {
		justify-self: start;
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		cursor: pointer;
	}
	.hp-msg-cancel {
		justify-self: start;
		background: transparent;
		border: var(--hx-border-thin) solid var(--hx-color-border);
		cursor: pointer;
	}
	label,
	input,
	span {
		min-width: 0;
		max-width: 100%;
		overflow-wrap: anywhere;
	}
	button.remove {
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
	}
	button:disabled {
		opacity: var(--hx-opacity-disabled);
	}
	.hp-msg-feedback {
		margin: var(--hx-space-6) var(--hx-space-12) 0;
		font-size: var(--hx-type-size-xs);
		overflow-wrap: anywhere;
	}
	.hp-msg-status {
		color: var(--hx-color-text-muted);
	}
</style>
