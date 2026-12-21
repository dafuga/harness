<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import BrandMark from '$shared/shared-primitives/BrandMark.svelte';
	import type { Snippet } from 'svelte';
	export interface SignInPairing {
		code: string;
		onNewCode?: () => void;
		onLogout?: () => void;
	}
	let { children, pairing }: { children?: Snippet; pairing?: SignInPairing } = $props();
	const formattedCode = $derived.by(() => {
		const digits = (pairing?.code ?? '').replace(/\s+/g, '');
		return digits.length === 6 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
	});
	const spokenCode = $derived(formattedCode.replace(/\s+/g, '').split('').join(' '));
</script>

<hx-main data-part="SignInPage" class="gate" aria-label="Sign in to Harness">
	<hx-div class={pairing ? 'card join' : 'card'}>
		<hx-span class="logo"><BrandMark size={pairing ? 28 : 36} label="Harness" /></hx-span>
		{#if pairing}
			<hx-h1 class="title">Connect this device</hx-h1>
			<hx-p class="lead">Enter this code on a device you already use.</hx-p>
			<output class="code" aria-label={`Code ${spokenCode}`}>{formattedCode}</output>
			<hx-p class="hint"
				>There, open Settings, then Connect a device. The code works once, for 10 minutes.</hx-p
			>
			<hx-div class="waiting"
				><hx-i class="spin" aria-hidden="true"></hx-i>Waiting for your other device</hx-div
			>
			<hx-p class="hint"
				>Your tasks are stored locked. This device can only read them after you approve it.</hx-p
			>
			<hx-div class="actions">
				<hx-button type="button" class="action-btn" onclick={pairing.onNewCode}>New code</hx-button>
				<hx-button type="button" class="action-btn" onclick={pairing.onLogout}>Log out</hx-button>
			</hx-div>
			<hx-p class="hint">No other device? Use your recovery key.</hx-p>
		{:else}
			<hx-h1 class="title">Harness Hub</hx-h1>
			<hx-p class="hint"
				>See what your agents are doing, answer what they ask, from any device.</hx-p
			>
			{@render children?.()}
			<hx-p class="hint">Use the same account on every device.</hx-p>
		{/if}
	</hx-div>
</hx-main>

<style>
	.gate {
		box-sizing: border-box;
		min-height: 100dvh;
		display: grid;
		grid-template-rows: 1fr auto 2.5fr;
		justify-items: center;
		align-items: start;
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
		grid-row: 2;
		display: grid;
		justify-items: center;
		gap: var(--hx-space-14);
		width: min(500px, 100%);
		min-width: 0;
		padding: var(--hx-space-38) var(--hx-space-28);
		text-align: center;
		background: var(--hx-color-surface-raised);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-xlarge);
		box-shadow: var(--hx-shadow-float);
	}
	.card.join {
		padding: var(--hx-space-38) var(--hx-space-28) var(--hx-space-96, 96px);
	}
	.logo {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		color: var(--hx-color-primary);
		background: #14233b;
		border-radius: var(--hx-radius-medium);
	}
	.title {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-tight);
		letter-spacing: var(--hx-style-tracking-tight);
	}
	.lead {
		margin: 0;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-medium);
		line-height: var(--hx-style-leading-normal);
	}
	.code {
		font-family: var(--hx-font-family-mono, ui-monospace, Menlo, monospace);
		font-size: 44px;
		font-weight: var(--hx-style-weight-bold);
		line-height: 1.1;
		letter-spacing: 3px;
		padding: var(--hx-space-16) var(--hx-space-22, 22px);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-xlarge);
		background: var(--hx-color-inset);
		white-space: nowrap;
	}
	.waiting {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
	}
	.spin {
		flex: none;
		width: 14px;
		height: 14px;
		border: 2px solid var(--hx-color-border-strong);
		border-top-color: var(--hx-color-info);
		border-radius: var(--hx-radius-round);
		animation: spin 1s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
	}
	.actions {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--hx-space-10);
		flex-wrap: wrap;
	}
	.action-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 40px;
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-bubble);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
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
		.gate {
			grid-template-rows: 1fr auto 2.85fr;
		}
		.card.join {
			gap: var(--hx-space-14);
			padding: var(--hx-space-34, 34px) var(--hx-space-24) 102px;
		}
		.card {
			gap: var(--hx-space-15);
		}
		.card :global(.google-button) {
			min-height: 42px;
		}
	}
</style>
