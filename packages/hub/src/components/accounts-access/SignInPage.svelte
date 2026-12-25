<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import BrandMark from '$shared/shared-primitives/BrandMark.svelte';
	import type { Snippet } from 'svelte';
	/** The one card of signing in: the front door, and approving a device with its own words. */
	let {
		title = 'Harness Hub',
		lede,
		footnote = 'Use the same account on every device.',
		standalone = false,
		logo = 60,
		children
	}: {
		title?: string;
		lede?: string;
		footnote?: string;
		standalone?: boolean;
		logo?: 44 | 60;
		children: Snippet;
	} = $props();
</script>

<hx-main data-part="SignInPage" class="gate" class:standalone aria-label="Sign in to Harness">
	<hx-div class="card">
		<hx-span class="logo" class:compact-logo={logo === 44}
			><BrandMark size={logo === 44 ? 26 : 36} label="Harness" /></hx-span
		>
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
	/* The Hub shell's own palette when this card sits outside AppShell (e.g. device approval). */
	.gate.standalone {
		--hx-color-surface: var(--hx-color-hub-surface);
		--hx-color-surface-raised: var(--hx-color-hub-surface);
		--hx-color-background: var(--hx-color-hub-background);
		--hx-color-text: var(--hx-color-hub-text);
		--hx-color-text-muted: var(--hx-color-hub-text-quiet);
		--hx-color-border: var(--hx-color-hub-line);
		--hx-color-border-strong: var(--hx-color-hub-line-strong);
	}
	.gate {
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
		display: grid;
		place-items: center;
		width: 60px;
		height: 60px;
		color: var(--hx-color-primary);
		background: var(--hx-color-background);
		border-radius: var(--hx-radius-large);
	}
	.logo.compact-logo {
		width: var(--hx-space-44);
		height: var(--hx-space-44);
	}
	.title {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-tight);
		letter-spacing: var(--hx-style-tracking-tight);
		overflow-wrap: anywhere;
	}
	.lede {
		margin: 0;
		font-size: var(--hx-type-size-md);
		line-height: var(--hx-style-leading-normal);
		overflow-wrap: anywhere;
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
