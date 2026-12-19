<script module lang="ts">
	export const example = {
		mode: 'add' as const,
		placeholder: 'Add a task…'
	};
</script>

<script lang="ts">
	let {
		mode = 'add',
		placeholder,
		disabled = false,
		onSubmit,
		onAttach,
		onVoice
	}: {
		mode?: 'add' | 'reply';
		placeholder?: string;
		disabled?: boolean;
		onSubmit?: (text: string) => void;
		onAttach?: () => void;
		onVoice?: () => void;
	} = $props();

	let value = $state('');
	let resolvedPlaceholder = $derived(
		placeholder ?? (mode === 'reply' ? 'Reply to task' : 'Add a task…')
	);

	function submit(event: SubmitEvent) {
		event.preventDefault();
		const text = value.trim();
		if (!text || disabled) return;
		onSubmit?.(text);
		value = '';
	}
</script>

<form class="duet-composer" class:reply={mode === 'reply'} onsubmit={submit}>
	{#if mode === 'reply' && onAttach}
		<button
			type="button"
			class="duet-composer-icon"
			aria-label="Add attachment"
			{disabled}
			onclick={onAttach}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M12 5v14M5 12h14" />
			</svg>
		</button>
	{/if}
	<input
		type="text"
		class="duet-composer-input"
		bind:value
		placeholder={resolvedPlaceholder}
		aria-label={resolvedPlaceholder}
		{disabled}
	/>
	{#if value.trim().length > 0}
		<button type="submit" class="duet-composer-send" aria-label="Send" {disabled}>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M12 19V5M6 11l6-6 6 6" />
			</svg>
		</button>
	{:else if onVoice}
		<button
			type="button"
			class="duet-composer-send"
			aria-label="Voice input"
			{disabled}
			onclick={onVoice}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<rect x="9" y="3" width="6" height="11" rx="3" />
				<path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
			</svg>
		</button>
	{/if}
</form>

<style>
	.duet-composer {
		display: flex;
		align-items: center;
		gap: var(--hx-space-4);
		min-height: var(--hx-space-50);
		padding: var(--hx-space-6) var(--hx-space-6) var(--hx-space-6) var(--hx-space-20);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-bubble);
		box-shadow: var(--hx-shadow-float);
	}

	.duet-composer.reply {
		padding-left: var(--hx-space-6);
	}

	.duet-composer-input {
		flex: 1;
		min-width: 0;
		min-height: var(--hx-space-44);
		border: 0;
		background: transparent;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-base);
	}

	.duet-composer-input::placeholder {
		color: var(--hx-color-text-muted);
	}

	.duet-composer-icon {
		display: grid;
		place-items: center;
		width: var(--hx-space-44);
		height: var(--hx-space-44);
		border: 0;
		border-radius: var(--hx-radius-round);
		background: transparent;
		color: var(--hx-color-text-supporting);
		cursor: pointer;
		flex: none;
	}

	.duet-composer-send {
		display: grid;
		place-items: center;
		width: var(--hx-space-44);
		height: var(--hx-space-44);
		border: 0;
		border-radius: var(--hx-radius-round);
		background: var(--hx-color-inverse);
		color: var(--hx-color-inverse-text);
		cursor: pointer;
		flex: none;
	}

	.duet-composer-icon svg,
	.duet-composer-send svg {
		width: var(--hx-space-20);
		height: var(--hx-space-20);
		fill: none;
		stroke: currentColor;
		stroke-width: var(--hx-border-thick);
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
