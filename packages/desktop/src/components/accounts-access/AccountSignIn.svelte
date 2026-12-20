<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_2vrw624qcu -->
<script lang="ts">
	import { asset } from '$app/paths';
	import SignInPage from '$hub/components/accounts-access/SignInPage.svelte';
	import type { NativeHostedStatus } from '../../models/projects-sessions/ProjectContext.types';
	import { hostedAddress } from '../../utils/networking-security/hostedAddress';

	let {
		status,
		error,
		busy,
		connect,
		cancel,
		retry
	}: {
		status?: NativeHostedStatus;
		error: string;
		busy: boolean;
		connect: (google: boolean) => void;
		cancel: () => void;
		retry: () => void;
	} = $props();
	const waiting = $derived(status?.state === 'pending');
	const code = $derived(waiting ? status?.handoff?.userCode?.trim() || undefined : undefined);
	const address = $derived(hostedAddress(code ? status?.handoff?.verificationUrl : undefined));
</script>

{#if !status && !error}
	<hx-main class="startup-status">
		<hx-div class="startup-content" role="status">
			<hx-img src={asset('/favicon.svg')} alt="Harness" width="40" height="40" />
			<hx-span class="startup-spinner" aria-hidden="true"></hx-span>
			<hx-span>Loading Harness…</hx-span>
		</hx-div>
	</hx-main>
{:else}
	<SignInPage>
		<hx-div class="sign-in-inner" data-harness-component="account-sign-in">
			{#if waiting}
				{#if code}
					<hx-p role="status">Enter this code on the Harness Hub.</hx-p>
					<hx-p class="code">{code}</hx-p>
					{#if address}<hx-p>{address}</hx-p>{/if}
				{:else}
					<hx-p class="waiting" role="status">Waiting for Google…</hx-p>
					<hx-p class="note">Finish signing in in your browser.</hx-p>
				{/if}
				<hx-button type="button" class="action-button" disabled={busy} onclick={cancel}>
					Cancel
				</hx-button>
			{:else if status?.configured}
				<hx-button
					type="button"
					class="sign-in-button"
					disabled={busy}
					aria-label="Sign in with Google"
					onclick={() => connect(true)}
				>
					Sign in with Google
				</hx-button>

				<hx-button type="button" class="recovery" disabled={busy} onclick={() => connect(false)}>
					Use a one-time code
				</hx-button>
			{:else if error || status}
				{#if !error}<hx-p role="alert">Sign-in is unavailable for this build.</hx-p>{/if}
				<hx-button type="button" class="action-button" disabled={busy} onclick={retry}>
					Try again
				</hx-button>
			{/if}
			{#if error}<hx-p class="error" role="alert">{error}</hx-p>{/if}
		</hx-div>
	</SignInPage>
{/if}

<style>
	.sign-in-inner {
		display: grid;
		justify-items: center;
		gap: var(--hx-space-12);
		width: min(100%, 420px);
		margin: 0 auto;
		min-width: 0;
		text-align: center;
		overflow-wrap: anywhere;
	}
	.sign-in-button {
		color-scheme: normal;
		min-height: 44px;
		border: 1px solid #747775;
		background: #202124;
		color: #ffffff;
		border-radius: 9999px;
		font-weight: 500;
		padding: 0 20px;
		cursor: pointer;
	}
	.sign-in-button:disabled {
		opacity: 0.6;
	}
	.action-button {
		min-height: 44px;
		border: 1px solid #5c5b55;
		background: #242424;
		color: #f5f4f1;
		border-radius: var(--hx-radius-control);
		font-weight: 500;
		padding: 0 18px;
		cursor: pointer;
	}
	.action-button:disabled {
		opacity: 0.6;
	}
	.note,
	.recovery {
		margin: 0;
		color: #a3a19a;
		font-size: var(--hx-type-size-xs);
	}
	.recovery {
		min-height: 44px;
		border: 0;
		background: transparent;
	}
	.waiting,
	.error {
		margin: 0;
		padding: var(--hx-space-8) var(--hx-space-12);
		border-radius: var(--hx-radius-control);
	}
	.waiting {
		background: #242424;
		color: #f5f4f1;
		border: 1px solid #5c5b55;
	}
	.error {
		background: #421f22;
		color: #ffd7d9;
		border: 1px solid #8f3d43;
	}
	.code {
		font: var(--hx-type-size-heading) var(--hx-font-family-code);
	}
</style>
