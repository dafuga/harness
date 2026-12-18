<script module lang="ts">
	export const example = {
		message: {
			id: 'm1',
			sender: 'agent' as const,
			author: 'Harness',
			text: 'Finished the preview build. Details at https://example.com/preview.',
			time: '2m ago'
		}
	};
</script>

<script lang="ts">
	import type { DuetTaskMessage } from './duetTasks.types';

	let { message }: { message: DuetTaskMessage } = $props();

	function splitLinks(text: string): Array<{ text: string; href?: string }> {
		const parts: Array<{ text: string; href?: string }> = [];
		const urlRe = /https?:\/\/[^\s<>()]+/g;
		let last = 0;
		for (const match of text.matchAll(urlRe)) {
			const idx = match.index ?? 0;
			if (idx > last) parts.push({ text: text.slice(last, idx) });
			const raw = match[0].replace(/[.,;:!?]+$/, '');
			parts.push({ text: raw, href: raw });
			last = idx + raw.length;
		}
		if (last < text.length) parts.push({ text: text.slice(last) });
		return parts;
	}

	let segments = $derived(splitLinks(message.text));
</script>

<article class="duet-msg" data-sender={message.sender}>
	<header class="duet-msg-meta">
		<span class="duet-msg-author">{message.author}</span>
		<time class="duet-msg-time">{message.time}</time>
	</header>
	<p class="duet-msg-body">
		{#each segments as seg, i (`${message.id}-${i}`)}
			{#if seg.href}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a class="duet-msg-link" href={seg.href} target="_blank" rel="noopener noreferrer">
					{seg.text}
				</a>
			{:else}
				{seg.text}
			{/if}
		{/each}
	</p>
</article>

<style>
	.duet-msg {
		display: grid;
		gap: var(--hx-space-4);
		max-width: 100%;
		padding: var(--hx-space-12) var(--hx-space-14);
		border-radius: var(--hx-radius-xlarge);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}

	.duet-msg[data-sender='user'] {
		background: var(--hx-color-bubble);
	}

	.duet-msg-meta {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--hx-space-8);
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}

	.duet-msg-author {
		font-weight: var(--hx-style-weight-semibold);
	}

	.duet-msg-body {
		margin: 0;
		font-size: var(--hx-type-size-md);
		line-height: var(--hx-style-leading-copy);
		overflow-wrap: anywhere;
	}

	.duet-msg-link {
		color: var(--hx-color-primary-ink);
		text-decoration: underline;
		overflow-wrap: anywhere;
	}
</style>
