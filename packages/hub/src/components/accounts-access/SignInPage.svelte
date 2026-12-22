<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	/** The one card of signing in: the front door, and approving a device with its own words. */
	let {
		title = 'Harness Hub',
		lede,
		footnote = 'Use the same account on every device.',
		children
	}: { title?: string; lede?: string; footnote?: string; children: Snippet } = $props();
</script>

<hx-main data-part="SignInPage" class="gate" aria-label="Sign in to Harness">
	<hx-div class="card">
		<hx-img class="logo" src="/favicon.svg" alt="Harness" width="44" height="44" />
		<hx-h1 class="title">{title}</hx-h1>
		{#if lede}<hx-p class="lede">{lede}</hx-p>
		{:else}<hx-p class="hint"
				>See what your agents are doing, answer what they ask, from any device.</hx-p
			>{/if}
		{@render children()}
		{#if footnote}<hx-p class="hint">{footnote}</hx-p>{/if}
	</hx-div>
</hx-main>

<style>
	/* The Hub shell's own palette: this card is outside the shell. */
	.gate {
		--hx-color-surface: #212121;
		--hx-color-surface-raised: #212121;
		--hx-color-background: #191919;
		--hx-color-text: #f5f4f1;
		--hx-color-text-muted: #a3a19a;
		--hx-color-border: #31312e;
		--hx-color-border-strong: #5c5b55;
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
	:global(:root[data-theme='light']) .gate {
		--hx-color-surface: #f1f0ed;
		--hx-color-surface-raised: #f1f0ed;
		--hx-color-background: #fbfaf8;
		--hx-color-text: #191919;
		--hx-color-text-muted: #65645e;
		--hx-color-border: #dedcd6;
		--hx-color-border-strong: #c9c6be;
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
		width: 44px;
		height: 44px;
	}
	.title {
		margin: 0;
		font-size: 25px;
		font-weight: var(--hx-style-weight-bold);
		line-height: 1.2;
		letter-spacing: normal;
	}
	.lede {
		margin: 0;
		font-size: 15px;
		line-height: 22px;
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
</style>
