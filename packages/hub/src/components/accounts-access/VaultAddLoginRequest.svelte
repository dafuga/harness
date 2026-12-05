<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_f3x5qpaye6 -->
<script module lang="ts">
	export const example = {
		summary: 'Add a login for npm',
		site: 'npmjs.com',
		computer: 'Studio Mac',
		timeLeft: '45s'
	};
</script>

<script lang="ts">
	import DetailList from '$reports/components/shared-primitives/DetailList.svelte';
	import type { VaultAddLoginRow } from './VaultAddLoginRequest.types';

	let {
		summary,
		site,
		computer,
		timeLeft
	}: { summary: string; site: string; computer: string; timeLeft: string } = $props();
	const rows: VaultAddLoginRow[] = $derived([
		{ label: 'Site', value: site },
		{ label: 'Computer', value: computer },
		{ label: 'Time left', value: timeLeft, valueClass: 'request-time' }
	]);
</script>

<hx-section class="request" data-harness-component="vault-add-login-request">
	<hx-h2>Login</hx-h2>
	<hx-div class="request-card">
		<hx-p class="request-summary">{summary}</hx-p>
		<DetailList {rows} rowKey={(row: VaultAddLoginRow) => row.label} className="request-rows">
			{#snippet label(row: VaultAddLoginRow)}{row.label}{/snippet}
			{#snippet children(row: VaultAddLoginRow)}<hx-span class={row.valueClass}>{row.value}</hx-span
				>{/snippet}
		</DetailList>
	</hx-div>
</hx-section>

<style>
	h2 {
		margin: 0 0 var(--hx-space-10);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-bold);
		line-height: normal;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	.request-card {
		padding: var(--hx-space-20);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface-card);
	}
	.request-summary {
		margin: 0;
		padding-bottom: var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		font-size: var(--hx-type-size-lg);
		font-weight: var(--hx-style-weight-semibold);
		line-height: normal;
		overflow-wrap: anywhere;
	}
	.request-card :global(.request-rows) {
		display: block;
		margin: 0;
		padding: 0;
	}
	.request-card :global(.request-rows .detail-row) {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-16);
		padding: var(--hx-space-14) 0;
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		font-size: var(--hx-type-size-sm);
		line-height: normal;
	}
	.request-card :global(.request-rows .detail-row:last-child) {
		padding-bottom: 0;
		border-bottom: 0;
	}
	.request-card :global(.request-rows dt) {
		color: var(--hx-color-text-muted);
	}
	.request-card :global(.request-rows dd) {
		color: var(--hx-color-text-dialog);
		min-width: 0;
		margin: 0;
		font-weight: var(--hx-style-weight-semibold);
		text-align: right;
		overflow-wrap: anywhere;
	}
	.request-time {
		display: inline-block;
		padding: var(--hx-space-3) var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-primary-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
	}

	@media (max-width: 600px) {
		.request {
			padding: var(--hx-space-16);
			border: var(--hx-border-thin) solid var(--hx-color-option-line);
			border-radius: var(--hx-radius-large);
			background: var(--hx-color-ask);
		}
		.request-card {
			padding: 0;
			border: 0;
			background: none;
		}
		.request-summary {
			margin-bottom: var(--hx-space-12);
			padding: 0;
			border: 0;
			font-size: 1.0625rem;
			line-height: 1.35;
		}
		.request-card :global(.request-rows .detail-row),
		.request-card :global(.request-rows .detail-row:last-child) {
			min-height: var(--hx-space-44);
			gap: var(--hx-space-12);
			padding: 0;
			border-top: var(--hx-border-thin) solid var(--hx-color-option-line);
			border-bottom: 0;
			font-size: var(--hx-type-size-md);
		}
		.request-time {
			padding: var(--hx-space-2) var(--hx-space-10);
		}
	}
</style>
