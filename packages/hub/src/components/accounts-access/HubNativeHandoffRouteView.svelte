<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import HubFrame from '../shared-primitives/HubFrame.svelte';
	import LoginPanel from './login-panel/LoginPanel.svelte';
	import NativeApproval from '../shared-primitives/native-approval/NativeApproval.svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';

	let { handoffId = '', browserReturn = false }: { handoffId?: string; browserReturn?: boolean } =
		$props();
	const { session, api } = browserContext();
	let submitting = $state(false);
	let error = $state('');

	async function returnToApp() {
		if (submitting) return;
		submitting = true;
		error = '';
		try {
			const { callbackUrl } = await api.send<{ callbackUrl: string }>(
				'POST',
				'/api/auth/native/return',
				{ handoffId }
			);
			location.replace(callbackUrl);
		} catch {
			error = 'This sign-in could not finish. Start again in Harness.';
			submitting = false;
		}
	}
</script>

{#if session.actor && !browserReturn}
	{#key handoffId}<NativeApproval {handoffId} />{/key}
{:else}
	<HubFrame>
		<hx-div class="gate">
			<hx-h1>Connect a Harness device</hx-h1>
			{#if session.actor && browserReturn}
				<hx-section class="hub-card gate-card">
					<hx-p class="muted">Sign in to the Harness app as {session.actor.email}.</hx-p>
					<hx-div class="return-actions">
						<hx-button
							class="primary"
							type="button"
							disabled={submitting}
							onclick={() => void returnToApp()}
						>
							Continue to Harness
						</hx-button>
						<hx-button type="button" disabled={submitting} onclick={() => void session.signOut()}>
							Use another Google account
						</hx-button>
					</hx-div>
					{#if error}<hx-p role="alert">{error}</hx-p>{/if}
				</hx-section>
			{:else}
				<LoginPanel
					reason={browserReturn
						? 'Sign in with Google to return to the Harness app.'
						: 'Sign in with Google to approve your Harness device. You then type the code it shows.'}
				/>
			{/if}
		</hx-div>
	</HubFrame>

	<style>
		.gate {
			display: grid;
			gap: var(--hx-space-18);
			text-align: center;
		}
		.gate :global(.gate-card) {
			justify-self: center;
			width: min(100%, 480px);
			text-align: left;
		}
		.gate :global(.gate-card > :first-child) {
			margin-top: 0;
		}
		.gate :global(.code-field),
		.gate :global(.code-field input) {
			min-height: 44px;
			font-family: var(--hx-font-family-code);
		}
		.gate :global(.gate-card button) {
			min-height: 44px;
		}
		.return-actions {
			display: flex;
			flex-wrap: wrap;
			gap: var(--hx-space-12);
		}
		.return-actions > :global(button) {
			flex: 1 1 auto;
		}
	</style>
{/if}
