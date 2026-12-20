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
		chat = false,
		maxlength
	}: {
		value: string;
		label: string;
		placeholder?: string;
		action: string;
		sending: boolean;
		send: () => Promise<void>;
		children?: Snippet;
		chat?: boolean;
		maxlength?: number;
	} = $props();
	function submit(event: Event) {
		event.preventDefault();
		if (value.trim() && !sending) void send();
	}
	function key(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
			if (event.repeat) event.preventDefault();
			else submit(event);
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
		rows={chat ? 1 : 3}
		aria-label={label}
		placeholder={placeholder ?? label}
		{maxlength}
		disabled={sending}
		bind:value
		onkeydown={key}
	></hx-textarea>
	{@render children?.()}
	<hx-button class:hp-chat-send={chat} type="submit" disabled={sending || !value.trim()}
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
	button:disabled {
		opacity: 0.55;
	}
</style>
