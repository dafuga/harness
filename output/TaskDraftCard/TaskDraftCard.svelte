<script lang="ts">
	export let recipient: string;
	export let body: string | undefined = undefined;
	let status: 'idle' | 'copying' | 'copied' | 'failed' = 'idle';

	async function handleCopy() {
		if (!body || status === 'copying') return;
		status = 'copying';
		try {
			await navigator.clipboard.writeText(body);
			status = 'copied';
		} catch {
			status = 'failed';
		}
	}
</script>

<div data-part="TaskDraftCard" data-private class:detail={!!body}>
	<strong>Draft for {recipient}</strong>
	{#if body}
		<p>{body}</p>
		<button type="button" disabled={status === 'copying'} on:click={handleCopy}>
			<span aria-live="polite">{status === 'copied' ? 'Copied' : 'Copy'}</span>
		</button>
		{#if status === 'failed'}
			<small role="alert">Couldn’t copy. Select the message and copy it manually.</small>
		{/if}
	{/if}
</div>

<style>
	div {
		display: grid;
		min-width: 0;
		gap: var(--hx-space-8);
		overflow-wrap: anywhere;
		color: var(--hx-color-primary-ink);
		font-size: var(--hx-type-size-sm);
	}
	.detail {
		background: var(--hx-color-primary-soft);
		padding: var(--hx-space-16);
		border-radius: var(--hx-radius-control);
	}
	p {
		white-space: pre-wrap;
		user-select: text;
		-webkit-user-select: text;
		color: var(--hx-color-text);
		font: inherit;
		margin: 0;
	}
	button {
		min-height: var(--hx-space-44);
		border: none;
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		font: inherit;
		font-weight: bold;
		cursor: pointer;
	}
</style>
