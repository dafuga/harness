<script module lang="ts">
	export const example = {
		heading: 'Sign in to Harness',
		actionLabel: 'Sign in with Google',
		hint: 'Approve access on your paired device to continue.'
	};
</script>

<script lang="ts">
	let {
		heading = 'Sign in to Harness',
		actionLabel = 'Sign in with Google',
		hint = 'Approve access on your paired device to continue.',
		onSignIn
	}: {
		heading?: string;
		actionLabel?: string;
		hint?: string;
		onSignIn?: () => void;
	} = $props();
</script>

<main class="hx-gate" aria-label={heading}>
	<h1>{heading}</h1>
	<button type="button" class="hx-primary" onclick={onSignIn}>{actionLabel}</button>
	<p class="hx-hint">{hint}</p>
</main>

<style>
	.hx-gate {
		display: grid;
		justify-items: center;
		align-content: center;
		gap: var(--hx-space-16);
		min-height: 100vh;
		padding: var(--hx-space-24);
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		text-align: center;
	}
	.hx-gate h1 {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
	}
	.hx-primary {
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-20);
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.hx-hint {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
	}
</style>
