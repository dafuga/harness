<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/opus-home.css';
	let { pending, open }: { pending?: number; open?: () => void } = $props();
</script>

<hx-section class="oh-page" data-harness-component="vault-page" aria-label="Vault requests">
	<hx-header class="vault-summary">
		<hx-p role="status">
			{#if pending === undefined}Request count unavailable.
			{:else if pending === 0}Nothing is waiting.
			{:else}{pending} {pending === 1 ? 'request' : 'requests'} waiting for review.
			{/if}
		</hx-p>
		<hx-p>Agents never see a password, card or key.</hx-p>
	</hx-header>
	<hx-div class="oh-group">
		<hx-h2>Vault on iPhone</hx-h2>
		{#if pending === undefined}
			<hx-p>Check Vault on your paired iPhone.</hx-p>
		{:else if pending && !open}
			<hx-p
				>Review {pending === 1 ? 'this request' : 'these requests'} in Vault on your paired iPhone.</hx-p
			>
		{:else}
			<hx-p>Passwords, cards and keys stay on your paired iPhone.</hx-p>
		{/if}
		{#if open}<hx-button type="button" onclick={open}>Open Vault</hx-button>{/if}
	</hx-div>
</hx-section>

<style>
	.vault-summary p {
		margin-top: var(--hx-space-4);
	}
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
