<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import HubFrame from '../shared-primitives/HubFrame.svelte';
	import InviteAccept from '../shared-primitives/InviteAccept.svelte';
	import LoginPanel from '../accounts-access/login-panel/LoginPanel.svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';

	let { projectId = '', invitationId = '' }: { projectId?: string; invitationId?: string } =
		$props();
	const { session } = browserContext();
</script>

<HubFrame>
	<hx-div class="gate">
		<hx-h1>Join a shared project</hx-h1>
		{#if session.actor}
			<InviteAccept {projectId} {invitationId} />
		{:else}
			<LoginPanel
				reason="Sign in with the Google account the invitation was made for. You then enter its code."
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
</style>
