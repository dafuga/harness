<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import BrandMark from '$shared/shared-primitives/BrandMark.svelte';
	import type { Snippet } from 'svelte';
	let { children }: { children: Snippet } = $props();
</script>

<hx-main class="gate" aria-label="Sign in to Harness">
	<hx-div class="card">
		<hx-span class="logo"><BrandMark size={36} label="Harness" /></hx-span>
		<hx-h1 class="title">Harness Hub</hx-h1>
		<hx-p class="hint">See what your agents are doing, answer what they ask, from any device.</hx-p>
		{@render children()}
		<hx-p class="hint">Use the same Google account on your phone and computer.</hx-p>
	</hx-div>
</hx-main>

<style>
	.gate {
		box-sizing: border-box;
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom));
		background: #191919;
		color: #f5f4f1;
	}
	:global(html[data-environment='capacitor'] body:has(.gate)) {
		--hx-color-background: #191919;
	}
	:global(html[data-environment='capacitor']) .gate {
		min-height: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom));
		padding: 16px;
	}
	.card {
		box-sizing: border-box;
		display: grid;
		justify-items: center;
		gap: 15px;
		width: min(500px, 100%);
		min-width: 0;
		padding: 38px 28px;
		text-align: center;
		background: #212121;
		border: 1px solid #5c5b55;
		border-radius: 20px;
		box-shadow: 0 8px 28px #00000080;
	}
	.logo {
		display: grid;
		place-items: center;
		width: 60px;
		height: 60px;
		color: #f2bf3f;
		background: #0b1a37;
		border-radius: 12px;
	}
	.title {
		margin: 0;
		font-size: 25px;
		line-height: 1.2;
		letter-spacing: -0.02em;
	}
	.hint {
		margin: 0;
		color: #a3a19a;
		font-size: 13.5px;
		line-height: 1.5;
	}
</style>
