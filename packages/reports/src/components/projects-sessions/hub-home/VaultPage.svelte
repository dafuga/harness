<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import PageHeader from './PageHeader.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let { pending, open }: { pending?: number; open?: () => void } = $props();
</script>

<hx-section
	class="oh-page"
	data-part="VaultPage"
	data-harness-component="vault-page"
	aria-label="Vault requests"
>
	<PageHeader title="Vault" composition="vault" />
	<hx-p>Passwords, cards and keys stay on your paired iPhone.</hx-p>
	<hx-div class="oh-group">
		<hx-h2>Waiting for you</hx-h2>
		<hx-p role="status">
			{#if pending === undefined}Request count unavailable. Check Vault on your paired iPhone.
			{:else if pending === 0}Nothing is waiting.
			{:else}{pending} {pending === 1 ? 'request' : 'requests'} waiting for review.
			{/if}
		</hx-p>
		{#if open}<hx-button type="button" onclick={open}>Open Vault</hx-button>
		{:else if pending}<hx-p>Review these requests in Vault on your paired iPhone.</hx-p>{/if}
	</hx-div>
</hx-section>

<style>
	h2 {
		font-size: 17px;
		font-weight: 600;
		margin: 0 0 12px;
	}
	.oh-group p {
		margin: 8px 0;
	}
	button {
		font: inherit;
		font-weight: 600;
		cursor: pointer;
		background: var(--oh-warn);
		color: #241905;
		border: none;
		border-radius: 24px;
		min-height: 44px;
		padding: 0 16px;
	}
</style>
