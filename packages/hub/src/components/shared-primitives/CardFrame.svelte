<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		appearance: 'card' as const
	};

	export const examples = {
		PrivateBrowsersPage: { density: 'comfortable' as const, children: runningSession },
		NewDeviceCodePage: {
			variant: 'filled' as const,
			// Read lazily: a direct snippet reference is reported as used before declaration.
			get children() {
				return pairingCode;
			}
		},
		ProjectGatePage: {
			variant: 'gate' as const,
			// Read lazily, as above: the gate content snippet is declared below.
			get children() {
				return gateContent;
			}
		}
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		appearance = 'card',
		density,
		variant,
		children
	}: {
		appearance?: 'card' | 'phone' | 'row';
		density?: 'comfortable';
		variant?: 'filled' | 'gate';
		children?: Snippet;
	} = $props();
</script>

{#snippet runningSession()}
	<hx-span>openai.com - Sign in</hx-span>
	<hx-span>daniel-primary-mbp</hx-span>
	<hx-span>Task</hx-span>
	<hx-span>Rotate OpenAI key</hx-span>
	<hx-span>live</hx-span>
	<hx-span>Started</hx-span>
	<hx-span>23:41</hx-span>
	<hx-span>Open viewer</hx-span>
{/snippet}

{#snippet pairingCode()}
	<hx-span>482 913</hx-span>
{/snippet}

{#snippet gateContent()}
	<hx-span>Atlas is locked</hx-span>
	<hx-span>Sign in with Google</hx-span>
	<hx-span>Studio Mac unlocks Atlas after your phone approves it.</hx-span>
{/snippet}

<hx-div
	class="card-frame {appearance}"
	data-harness-component="card-frame"
	data-density={density}
	data-variant={variant}
>
	{@render children?.()}
</hx-div>

<style>
	.card-frame {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 10px;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 14px 16px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-border);
		border-radius: 10px;
		color: var(--hx-color-text);
	}

	.card-frame.phone {
		padding: 14px;
		border-radius: 12px;
	}

	.card-frame.row {
		padding: 16px 20px;
		border-radius: 12px;
	}

	.card-frame[data-density='comfortable'] {
		padding: var(--hx-space-16) var(--hx-space-20);
		border-radius: var(--hx-radius-large);
	}

	.card-frame[data-variant='filled'] {
		padding: var(--hx-space-24) var(--hx-space-16);
		background: var(--hx-color-surface-raised);
		border: 0;
		border-radius: var(--hx-radius-large);
	}

	/* Gate panel frame only: the content rows and the picture belong to ProjectGatePage. */
	.card-frame[data-variant='gate'] {
		padding: var(--hx-space-44) var(--hx-space-40) var(--hx-space-40) var(--hx-space-40);
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-xlarge);
	}

	:global(html[data-theme='dark']) .card-frame[data-variant='gate'] {
		background: var(--hx-color-option);
		border-color: var(--hx-color-ask-line);
	}
</style>
