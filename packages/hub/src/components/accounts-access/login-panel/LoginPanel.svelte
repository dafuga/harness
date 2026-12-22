<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_eet4jbpzn4 -->
<script lang="ts">
	import { browserContext } from '../../../utils/development-tooling/browserContext';
	import { signInState } from '../../../lib/factories/SignInFactory';
	import { googleButton } from './googleButton';
	import EmailProofPanel from '../../verification-evidence/EmailProofPanel.svelte';
	let {
		reason = 'Sign in with Google to open the projects you own and the ones you were invited to.',
		compact = false
	}: { reason?: string; compact?: boolean } = $props();
	const { session } = browserContext();
	let holder = $state<HTMLDivElement>();
	let failure = $state('');
	const status = $derived(session.status);
	/** While an address waits for its code there is no Google button: the person finishes or cancels. */
	const proof = $derived(session.emailProof);
	const view = $derived(signInState(status, Boolean(proof)));
	/**
	 * Every rendering of the button has its own challenge: the nonce goes to Google, the CSRF
	 * value returns with the credential. Where sign-in is not configured nothing is loaded.
	 */
	$effect(() => {
		const clientId = view.screen === 'google' ? view.clientId : null;
		const element = holder;
		if (!clientId || !element) return;
		let stale = false;
		const credential = (value: string, csrf: string) => void session.signIn(value, csrf);
		void session
			.challenge()
			.then(({ nonce, csrf }) =>
				stale
					? undefined
					: googleButton(element, {
							clientId,
							nonce,
							credential: (value) => credential(value, csrf)
						})
			)
			.catch((cause: unknown) => {
				if (!stale) failure = String(cause);
			});
		return () => {
			stale = true;
		};
	});
</script>

<hx-section class={compact ? 'login-panel' : 'hub-card login-panel'}>
	{#if view.screen === 'checking'}<hx-p class="muted" role={session.error ? 'alert' : undefined}>
			{session.error || 'Checking sign-in…'}
		</hx-p>{:else if view.screen === 'unavailable'}<hx-h2>Sign-in is not configured</hx-h2>
		<hx-p>
			Google sign-in is not configured for this deployment. An administrator sets a Google client ID
			and a session secret; until then nobody can sign in and no project is shown.
		</hx-p>{:else if view.screen === 'email-proof' && proof}<EmailProofPanel
			{proof}
		/>{:else if view.screen === 'google'}
		{#if !compact}<hx-h2>Sign in to Harness</hx-h2>
			<hx-p>{reason}</hx-p>
			<hx-p class="muted">
				One Google account keeps the same projects on every device where you sign in, and new ones
				appear without reloading.
			</hx-p>
		{/if}
		<hx-div class="google-button" bind:this={holder}></hx-div>
		{#if failure || session.error}<hx-p class="error" role="alert">
				{failure || session.error}
			</hx-p>{/if}{/if}
</hx-section>
