<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Sign out' };
</script>

<script lang="ts">
	import SignOutButton from '../shared-primitives/SignOutButton.svelte';

	let {
		label,
		onsignout
	}: {
		label: string;
		onsignout?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-section
	class="sign-out-footer"
	data-harness-component="hub-account-menu-dialog-sign-out-footer"
>
	<SignOutButton {label} variant="wide" onclick={onsignout} />
</hx-section>

<style>
	.sign-out-footer {
		box-sizing: border-box;
		width: 399px;
		max-width: 100%;
		margin: 0;
		padding: 20px 24px 28px;
		background: var(--hx-color-surface);
		border-top: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
	}

	.sign-out-footer :global(.sign-out-button) {
		display: flex;
		box-sizing: border-box;
		width: 100%;
		height: 44px;
		min-height: 44px;
		margin: 0;
		padding: 0 16px;
		gap: 10px;
		justify-content: center;
		background: var(--hx-color-chip-need);
		border: 1px solid var(--hx-color-ask-line);
		border-radius: 10px;
		color: var(--hx-color-error-ink);
		font-size: 15px;
		font-weight: 600;
		line-height: normal;
		letter-spacing: normal;
	}

	.sign-out-footer :global(.sign-out-button .sign-out-icon) {
		width: 18px;
		height: 18px;
		flex: 0 0 18px;
		color: var(--hx-color-error-ink);
	}

	@media (max-width: 600px) {
		.sign-out-footer {
			width: 100%;
			padding: 0 16px;
			border-top: 0;
		}

		.sign-out-footer :global(.sign-out-button) {
			justify-content: flex-start;
			gap: 12px;
			height: 52px;
			min-height: 52px;
			padding: 0 14px;
			background: var(--hx-color-error-soft);
			border-color: var(--hx-color-error-line);
			border-radius: 12px;
		}

		.sign-out-footer :global(.sign-out-button .sign-out-icon) {
			width: 20px;
			height: 20px;
			flex: 0 0 20px;
		}
	}
</style>
