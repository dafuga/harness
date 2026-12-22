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

<hx-p class="lede">
	Confirm <hx-strong>{proof.email}</hx-strong> belongs to you to finish signing in. Choose Send code
	to receive an {EMAIL_CODE_LENGTH}-digit code.
</hx-p>
{#if proof.sent}<hx-p class="note" role="status">
		A code was sent to {proof.email}.{proof.expiresAt
			? ` It works until ${timeLabel(proof.expiresAt)}.`
			: ''}
	</hx-p>{/if}
<hx-form
	class="approve email-proof"
	onsubmit={(event) => {
		event.preventDefault();
		void verify();
	}}
>
	<hx-button
		class={proof.sent ? 'no' : 'go'}
		type="button"
		disabled={session.busy}
		onclick={() => void session.sendEmailCode()}
		>{proof.sent ? 'Resend code' : 'Send code'}</hx-button
	>
	<hx-label
		>{EMAIL_CODE_LENGTH}-digit code<hx-input
			class="code"
			placeholder={'0'.repeat(EMAIL_CODE_LENGTH)}
			bind:value={code}
			inputmode="numeric"
			autocomplete="one-time-code"
			maxlength={EMAIL_CODE_LENGTH}
			pattern={`[0-9]{${EMAIL_CODE_LENGTH}}`}
			spellcheck="false"
			disabled={!proof.sent}
		/></hx-label
	>
	{#if session.error}<hx-p class="note bad" role="alert">{session.error}</hx-p>{/if}
	<hx-div class="row">
		<hx-button class="go" type="submit" disabled={!complete || session.busy}>Verify</hx-button>
		<hx-button class="no" type="button" disabled={session.busy} onclick={() => void cancel()}
			>Cancel</hx-button
		>
	</hx-div>
</hx-form>
