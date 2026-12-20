<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	let {
		value = $bindable(),
		label,
		placeholder,
		action,
		sending,
		send,
		children,
		screenshot,
		chat = false,
		maxlength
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
	} = $props();
	const ready = $derived(value.trim() && !sending && !screenshot?.blocked);
	function selectFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (file && !sending && screenshot && !screenshot.processing) void screenshot.select(file);
	}
	function submit(event: Event) {
		event.preventDefault();
		if (ready) void send();
	}
	function key(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
			if (event.repeat) event.preventDefault();
			else submit(event);
		}
	}
</script>

<hx-form class:hp-chat-compose={chat} data-harness-component="message-box" onsubmit={submit}>
	<hx-textarea
		class:hp-chat-input={chat}
		rows={chat ? 1 : screenshot ? 5 : 3}
		aria-label={label}
		placeholder={placeholder ?? label}
		{maxlength}
		disabled={sending}
		bind:value
		onkeydown={key}
	></hx-textarea>
	{@render children?.()}
	{#if screenshot}
		<hx-label
			>Marked-up screenshot (optional)
			<hx-input-file
				accept="image/png,image/jpeg,image/webp"
				disabled={sending || screenshot.processing}
				onchange={selectFile}
			/>
		</hx-label>
		{#if screenshot.name}
			<hx-span>{screenshot.name}</hx-span>
			<hx-button
				class="remove"
				type="button"
				disabled={sending || screenshot.processing}
				onclick={screenshot.remove}>Remove screenshot</hx-button
			>
		{/if}
		{#if screenshot.status}<hx-p role="status">{screenshot.status}</hx-p>{/if}
	{/if}
	<hx-button class:hp-chat-send={chat} type="submit" disabled={!ready}
		>{sending ? 'Sending…' : action}</hx-button
	>
</hx-form>

<style>
	textarea {
		min-width: 0;
		font: inherit;
		color: inherit;
		resize: vertical;
	}
	textarea.hp-chat-input {
		padding-block: 10px;
	}
	form:not(.hp-chat-compose) {
		display: grid;
		gap: 10px;
		margin-block: 12px;
	}
	textarea:not(.hp-chat-input),
	button:not(.hp-chat-send) {
		font: inherit;
		background: var(--oh-line, #31312e);
		color: inherit;
		padding: 10px 16px;
		border-radius: 20px;
		border: 0;
		min-height: 44px;
	}
	button:not(.hp-chat-send) {
		justify-self: start;
		background: var(--oh-gold, #edc77a);
		color: #191919;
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
		opacity: 0.55;
	}
</style>
