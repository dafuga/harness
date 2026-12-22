<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	/** The one card of signing in: the front door, and approving a device with its own words. */
	/** The one card of signing in. `intro` is the front door's own line, off where a state says more. */
	let {
		title = 'Harness Hub',
		lede,
		intro = true,
		children
	}: { title?: string; lede?: string; intro?: boolean; children: Snippet } = $props();
</script>

<hx-main data-part="SignInPage" class="gate" aria-label="Sign in to Harness">
	<hx-div class="card">
		<hx-img class="logo" src="/favicon.svg" alt="Harness" width="44" height="44" />
		<hx-h1 class="title">{title}</hx-h1>
		{#if lede}<hx-p class="lede">{lede}</hx-p>
		{:else if intro}<hx-p class="hint"
				>See what your agents are doing, answer what they ask, from any device.</hx-p
			>{/if}
		{@render children()}
	</hx-div>
</hx-main>

<style>
	/* The Hub shell's own palette: this card is outside the shell. */
	.gate {
		--hx-color-surface: var(--hx-color-hub-surface);
		--hx-color-surface-raised: var(--hx-color-hub-surface);
		--hx-color-background: var(--hx-color-hub-background);
		--hx-color-text: var(--hx-color-hub-text);
		--hx-color-text-muted: var(--hx-color-hub-text-quiet);
		--hx-color-border: var(--hx-color-hub-line);
		--hx-color-border-strong: var(--hx-color-hub-line-strong);
		box-sizing: border-box;
		min-height: 100dvh;
		display: grid;
		grid-template-rows: 1fr auto 3fr;
		justify-items: center;
		font-family: var(--hx-font-family-body);
		padding: max(var(--hx-space-16), env(safe-area-inset-top)) var(--hx-space-16)
			max(var(--hx-space-16), env(safe-area-inset-bottom));
		background: var(--hx-color-background);
		color: var(--hx-color-text);
	}
	:global(html[data-environment='capacitor']) .gate {
		min-height: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom));
		padding: var(--hx-space-16);
	}
	.card {
		box-sizing: border-box;
		display: grid;
		justify-items: center;
		grid-row: 2;
		gap: var(--hx-space-14);
		width: min(500px, 100%);
		min-width: 0;
		padding: var(--hx-space-38) var(--hx-space-28);
		text-align: center;
		background: var(--hx-color-surface-raised);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-xlarge);
		box-shadow: var(--hx-shadow-float);
	}
	.logo {
		display: block;
		width: var(--hx-space-44);
		height: var(--hx-space-44);
	}
	.title {
		margin: 0;
		font-size: var(--hx-type-size-page-title);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-tight);
		letter-spacing: var(--hx-style-tracking-normal);
	}
	.lede {
		margin: 0;
		font-size: var(--hx-type-size-md);
		line-height: var(--hx-style-leading-copy);
	}
	.hint {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-normal);
	}
	.card :global(.google-button iframe) {
		color-scheme: normal;
	}
	.card :global(.google-button) {
		color-scheme: normal;
		display: grid;
		align-items: center;
		min-height: 40px;
		margin: 0;
	}
	@media (max-width: 600px) {
		.card {
			gap: var(--hx-space-15);
		}
		.card :global(.google-button) {
			min-height: 42px;
		}
	}

	.gate :global(.approve) {
		margin: var(--hx-space-3) 0 0;
		display: grid;
		justify-items: center;
		gap: var(--hx-space-13);
		width: 100%;
	}
	.gate :global(.approve label) {
		display: grid;
		justify-items: center;
		gap: var(--hx-space-8);
		width: 100%;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
	}
	.gate :global(.code) {
		box-sizing: border-box;
		width: min(100%, 22.125rem);
		min-height: calc(var(--hx-space-44) + var(--hx-space-14));
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-hub-inset);
		color: var(--hx-color-text);
		text-align: center;
		text-transform: uppercase;
		font-family: var(--hx-font-family-code);
		font-size: var(--hx-type-size-2xl);
		letter-spacing: var(--hx-style-tracking-caps);
	}
	.gate :global(.note) {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-tab);
	}
	.gate :global(summary) {
		margin-bottom: var(--hx-space-3);
		font-weight: var(--hx-style-weight-regular);
		cursor: pointer;
	}
	.gate :global(.bad) {
		color: var(--hx-color-hub-error);
	}
	.gate :global(.row) {
		display: flex;
		gap: var(--hx-space-8);
		justify-content: center;
	}
	.gate :global(.go),
	.gate :global(.no) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: var(--hx-space-36);
		padding: 0 var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		text-decoration: none;
		cursor: pointer;
	}
	.gate :global(.go) {
		border-color: var(--hx-color-primary);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	.gate :global(.go:disabled) {
		opacity: var(--hx-opacity-disabled);
		cursor: default;
	}
	@media (max-width: 600px) {
		.gate :global(.go),
		.gate :global(.no) {
			min-height: var(--hx-space-42);
		}
	}
</style>
