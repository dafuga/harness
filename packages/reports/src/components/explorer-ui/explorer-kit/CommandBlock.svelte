<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_chfbh7n647 -->
<script lang="ts">
	/** A labelled command for the reader to copy and run. */
	let {
		label,
		command,
		copyable = false
	}: { label: string; command: string; copyable?: boolean } = $props();
	let feedback = $state<{ command: string; copied: boolean }>();
	const status = $derived(feedback?.command === command ? feedback : undefined);

	async function copy() {
		const value = command;
		try {
			await navigator.clipboard.writeText(value);
			feedback = { command: value, copied: true };
		} catch {
			feedback = { command: value, copied: false };
		}
	}
</script>

<hx-figure class="ex-command">
	<hx-figcaption>{label}</hx-figcaption>
	{#if copyable}
		<hx-div class="command-copy">
			<hx-pre><hx-code>{command}</hx-code></hx-pre>
			<hx-button type="button" aria-label="Copy command" title="Copy command" onclick={copy}>
				<hx-span class="copy-icon" aria-hidden="true"></hx-span>
			</hx-button>
		</hx-div>
		<hx-span class="copy-status" role="status"
			>{status
				? status.copied
					? 'Copied'
					: 'Copy failed. Select the command to copy it.'
				: ''}</hx-span
		>
	{:else}
		<hx-pre><hx-code>{command}</hx-code></hx-pre>
	{/if}
</hx-figure>

<style>
	.ex-command {
		display: grid;
		gap: var(--hx-space-6);
		min-width: 0;
	}
	.ex-command figcaption {
		color: var(--ex-muted);
		font-size: var(--hx-type-size-compact);
	}
	.ex-command pre {
		margin: 0;
		padding: var(--hx-space-10) var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--ex-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-background);
		color: var(--ex-text);
		font-size: var(--hx-type-size-sm);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.ex-command:has(.command-copy) {
		margin: var(--hx-space-8) 0;
	}
	.command-copy {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: start;
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-background);
	}
	.command-copy pre {
		border: 0;
		color: var(--hx-color-text);
		user-select: text;
	}
	.command-copy code {
		font-family: var(--hx-font-family-code);
	}
	.command-copy button {
		display: grid;
		place-items: center;
		min-width: var(--hx-space-44);
		min-height: var(--hx-space-44);
		border: 0;
		border-radius: var(--hx-radius-small);
		background: transparent;
		color: var(--hx-color-text-supporting);
		cursor: pointer;
	}
	.command-copy button:hover {
		background: var(--hx-color-hover);
	}
	.copy-icon {
		position: relative;
		width: var(--hx-space-12);
		height: var(--hx-space-14);
		border: var(--hx-border-thin) solid currentColor;
		border-radius: var(--hx-space-2);
	}
	.copy-icon::after {
		position: absolute;
		inset: var(--hx-space-2) calc(-1 * var(--hx-space-4)) calc(-1 * var(--hx-space-4))
			var(--hx-space-2);
		border: var(--hx-border-thin) solid currentColor;
		border-radius: var(--hx-space-2);
		background: var(--hx-color-background);
		content: '';
	}
	.ex-command:has(.command-copy) figcaption,
	.copy-status {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.copy-status:empty {
		position: absolute;
	}
</style>
