<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import BrandMark from '$shared/shared-primitives/BrandMark.svelte';
	import type { Snippet } from 'svelte';
	let { children }: { children: Snippet } = $props();
</script>

<hx-main data-part="SignInPage" class="gate" aria-label="Sign in to Harness">
	<hx-div class="card">
		<hx-span class="logo"><BrandMark size={36} label="Harness" /></hx-span>
		<hx-h1 class="title">Harness Hub</hx-h1>
		<hx-p class="hint">See what your agents are doing, answer what they ask, from any device.</hx-p>
		{@render children()}
		<hx-p class="hint">Use the same account on every device.</hx-p>
	</hx-div>
</hx-main>

<style>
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
	.title {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-tight);
		letter-spacing: var(--hx-style-tracking-tight);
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
