<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_3u5oqikjhu -->
<script lang="ts">
	import { forgetHubPush } from '../../lib/networking-security/hubPush';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	const { api, session } = browserContext();

	function signOut() {
		// Notifications never hold up signing out.
		void forgetHubPush(api)
			.catch(() => {})
			.then(() => session.signOut());
	}
</script>

{#if session.actor}
	<hx-span class="account-name">{session.actor.name}</hx-span>
	<hx-button type="button" disabled={session.busy} onclick={signOut}>Log out</hx-button>
{/if}
