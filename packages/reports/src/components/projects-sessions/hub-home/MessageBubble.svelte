<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';

	let {
		from,
		text,
		time,
		author,
		status,
		statusText = null,
		liveStatus = false,
		link = null,
		hiddenCount = 0,
		historyExpanded = false,
		onToggleHistory,
		actions,
		as = 'div'
	}: {
		from: 'agent' | 'you';
		text: string;
		time: string;
		author?: string;
		status?: string;
		statusText?: string | null;
		liveStatus?: boolean;
		link?: { href: string; label?: string } | null;
		hiddenCount?: number;
		historyExpanded?: boolean;
		onToggleHistory?: () => void;
		actions?: Snippet;
		as?: 'div' | 'li';
	} = $props();

	function safeHref(raw: string | undefined): string | null {
		if (!raw) return null;
		try {
			const parsed = new URL(raw);
			return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
		} catch {
			return null;
		}
	}

	const validLink = $derived.by(() => {
		const href = safeHref(link?.href);
		return href ? { href, label: link?.label?.trim() || href } : null;
	});
	const meta = $derived(statusText ? `${statusText} · ${time}` : time);
	const showHistory = $derived(hiddenCount > 0 && Boolean(onToggleHistory));
	const historyLabel = $derived(
		historyExpanded
			? 'Hide earlier messages'
			: `Show ${hiddenCount} earlier ${hiddenCount === 1 ? 'message' : 'messages'}`
	);
	const hasText = $derived(Boolean(text.trim()));
</script>

{#snippet content()}
	{#if author}
		<hx-span class="hp-chat-author">{author}</hx-span>
	{/if}
	{#if hasText}
		<hx-p class="hp-chat-text"><LinkifiedText {text} /></hx-p>
	{:else if !validLink}
		<hx-p class="hp-chat-text hp-chat-missing">Message text unavailable.</hx-p>
	{/if}
	{#if validLink}
		<hx-a class="hp-chat-link" href={validLink.href} target="_blank" rel="noopener noreferrer"
			>{validLink.label}</hx-a
		>
	{/if}
	<hx-span class="hp-chat-time" role={liveStatus ? 'status' : undefined}>{meta}</hx-span>
	{#if actions}
		<hx-div class="hp-chat-actions">{@render actions()}</hx-div>
	{/if}
{/snippet}

{#if showHistory}
	<hx-button
		type="button"
		class="hp-chat-history-toggle"
		aria-expanded={historyExpanded}
		onclick={() => onToggleHistory?.()}
	>
		{historyLabel}
	</hx-button>
{/if}

{#if as === 'li'}
	<hx-li
		class="hp-chat-bubble"
		data-part="MessageBubble" data-harness-component="message-bubble"
		data-from={from}
		data-status={status}
	>
		{@render content()}
	</hx-li>
{:else}
	<hx-div
		class="hp-chat-bubble"
		data-part="MessageBubble" data-harness-component="message-bubble"
		data-from={from}
		data-status={status}
	>
		{@render content()}
	</hx-div>
{/if}

<style>
	div,
	li {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	p {
		white-space: pre-wrap;
	}
	.hp-chat-author {
		font-weight: var(--hx-style-weight-semibold);
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
	.hp-chat-missing {
		color: var(--hx-color-text-muted);
		font-style: var(--hx-style-font-italic);
	}
	.hp-chat-link {
		color: var(--hx-color-primary-ink);
		text-decoration: underline;
		text-underline-offset: 0.15em;
		overflow-wrap: anywhere;
	}
	.hp-chat-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-8);
	}
	.hp-chat-history-toggle {
		min-height: 44px;
		padding: 0 var(--hx-space-12);
		border-radius: var(--hx-radius-small);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: transparent;
		color: var(--hx-color-text);
		font: inherit;
		cursor: pointer;
		justify-self: center;
	}
</style>
