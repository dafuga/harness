<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ihu6stkgde -->
<script lang="ts">
	import { timeLabel } from '$desktop/utils/shared-primitives/timeLabel';
	import type { EmailProofStatus } from '../../models/accounts-access/HubAuth.types';
	import { EMAIL_CODE_LENGTH } from '../../models/accounts-access/HubAuth.types';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	let { proof }: { proof: EmailProofStatus } = $props();
	const { session } = browserContext();
	let code = $state('');
	const complete = $derived(new RegExp(`^[0-9]{${EMAIL_CODE_LENGTH}}$`).test(code));
	/**
	 * The code is typed here and sent in a body; it is kept nowhere else. Whether anyone is
	 * signed in afterwards is what the server then says, not what this form assumes.
	 */
	async function verify() {
		if (!complete || session.busy) return;
		if (await session.verifyEmail(code)) code = '';
	}
	async function cancel() {
		code = '';
		await session.signOut();
	}
</script>

<hx-form
	class="hub-form email-proof"
	onsubmit={(event) => {
		event.preventDefault();
		void verify();
	}}
>
	<hx-h2>Confirm your email address</hx-h2>
	<hx-p>
		Confirm <hx-strong>{proof.email}</hx-strong> belongs to you to finish signing in. Choose Send
		code to receive an {EMAIL_CODE_LENGTH}-digit code.
	</hx-p>
	{#if proof.sent}<hx-p role="status">
			A code was sent to {proof.email}.{proof.expiresAt
				? ` It works until ${timeLabel(proof.expiresAt)}.`
				: ''}
		</hx-p>{/if}
	<hx-button
		type="button"
		class:primary={!proof.sent}
		disabled={session.busy}
		onclick={() => void session.sendEmailCode()}
		>{proof.sent ? 'Resend code' : 'Send code'}</hx-button
	>
	<hx-label
		>{EMAIL_CODE_LENGTH}-digit code<hx-input
			bind:value={code}
			placeholder={'0'.repeat(EMAIL_CODE_LENGTH)}
			inputmode="numeric"
			autocomplete="one-time-code"
			maxlength={EMAIL_CODE_LENGTH}
			pattern={`[0-9]{${EMAIL_CODE_LENGTH}}`}
			spellcheck="false"
			disabled={!proof.sent}
		/></hx-label
	>
	{#if session.error}<hx-p class="error" role="alert">{session.error}</hx-p>{/if}
	<hx-div class="row">
		<hx-button class="primary" disabled={!complete || session.busy}>Verify</hx-button><hx-button
			type="button"
			disabled={session.busy}
			onclick={() => void cancel()}>Cancel</hx-button
		>
	</hx-div>
</hx-form>

<style>
	.email-proof {
		justify-items: center;
		overflow-wrap: anywhere;
		text-align: center;
	}
	.email-proof h2 {
		margin: 0;
		font-size: var(--hx-type-size-2xl);
		line-height: var(--hx-style-leading-tight);
		letter-spacing: var(--hx-style-tracking-tight);
	}
	.email-proof p {
		margin: 0;
		font-size: var(--hx-type-size-md);
		line-height: var(--hx-style-leading-normal);
		color: var(--hx-color-hub-text-supporting);
	}
	.email-proof [role='status'] {
		color: var(--hx-color-hub-text-quiet);
		font-size: var(--hx-type-size-compact-plus);
	}
	.email-proof .error {
		background: transparent;
		color: var(--hx-color-hub-error);
		padding: 0;
	}
	.email-proof label {
		min-width: 0;
		font-weight: var(--hx-style-weight-semibold);
	}
	.email-proof input {
		box-sizing: border-box;
		width: 100%;
		max-width: 100%;
		min-width: 0;
		min-height: calc(var(--hx-space-44) + var(--hx-space-14));
		font-family: var(--hx-font-family-code);
		font-size: var(--hx-type-size-2xl);
		letter-spacing: var(--hx-style-tracking-caps);
		text-align: center;
		background: var(--hx-color-hub-inset);
		color: var(--hx-color-hub-text);
		border: var(--hx-border-thin) solid var(--hx-color-hub-line-strong);
		border-radius: var(--hx-radius-large);
	}
	.email-proof .row {
		display: flex;
		gap: var(--hx-space-10);
	}
	.email-proof button {
		justify-self: center;
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-15);
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-hub-line);
		background: var(--hx-color-hub-bubble);
		color: var(--hx-color-hub-text);
	}
	.email-proof button.primary {
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
</style>
