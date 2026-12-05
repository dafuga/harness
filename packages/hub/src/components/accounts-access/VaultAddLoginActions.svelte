<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_eqhogfpe37 -->
<script module lang="ts">
	export const example = {};

	const face =
		'M3 6V4a1 1 0 011-1h2M12 3h2a1 1 0 011 1v2M15 12v2a1 1 0 01-1 1h-2M6 15H4a1 1 0 01-1-1v-2M6.5 7v1.5M11.5 7v1.5M9 7v3h-1M6.8 12c1.3 1 3.1 1 4.4 0';
	const check = 'M4 9.5l3.5 3.5L14 5.5';
	const ban = 'M9 3a6 6 0 100 12A6 6 0 109 3M4.8 13.2l8.4-8.4';
</script>

<script lang="ts">
	import type { VaultAddLoginActionsProps } from './VaultAddLoginActions.types';

	let { busy = false, onReview, onAdd, onDeny }: VaultAddLoginActionsProps = $props();
</script>

{#snippet icon(path: string, kind: string)}
	<hx-svg
		class={kind}
		viewBox="0 0 18 18"
		fill="none"
		stroke="currentColor"
		stroke-width="1.7"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
		focusable="false"><hx-svg-path d={path} /></hx-svg
	>
{/snippet}

<hx-div class="actions" data-harness-component="vault-add-login-actions">
	<hx-button type="button" class="action review" disabled={busy} onclick={onReview}>
		{@render icon(face, 'face')}Review with Face ID
	</hx-button>
	<hx-button type="button" class="action add" disabled={busy} onclick={onAdd}>
		{@render icon(check, 'wide-only')}{@render icon(face, 'phone-only')}Add with Face ID
	</hx-button>
	<hx-button type="button" class="action deny" disabled={busy} onclick={onDeny}>
		{@render icon(ban, 'wide-only')}Deny
	</hx-button>
</hx-div>

<style>
	.actions {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-12);
	}
	.action {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--hx-space-8);
		width: 100%;
		height: 46px;
		margin: 0;
		padding: 0 var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-large);
		font-family: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.action:disabled {
		cursor: default;
		opacity: 0.6;
	}
	.action svg {
		flex: none;
		width: var(--hx-space-18);
		height: var(--hx-space-18);
	}
	.action svg.phone-only {
		display: none;
	}
	.review {
		border-color: var(--hx-color-primary-line);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
	}
	.add {
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
	}
	.deny {
		border-color: var(--hx-color-error-soft);
		background: var(--hx-color-error-soft);
		color: var(--hx-color-error-ink);
	}

	@media (max-width: 600px) {
		.actions {
			gap: var(--hx-space-10);
		}
		.action {
			height: var(--hx-space-48);
			font-size: var(--hx-type-size-md);
		}
		.action svg {
			width: var(--hx-space-20);
			height: var(--hx-space-20);
		}
		.action svg.phone-only {
			display: block;
		}
		.action svg.wide-only {
			display: none;
		}
		.review {
			border-color: var(--hx-color-surface-card-line);
			background: var(--hx-color-ask);
			color: var(--hx-color-text-dialog);
		}
		.add {
			border-color: var(--hx-color-primary);
			background: var(--hx-color-primary);
			color: var(--hx-color-surface-card);
		}
		.deny {
			border-color: var(--hx-color-error-ink);
		}
	}
</style>
