<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import BrandMark from '$shared/shared-primitives/BrandMark.svelte';
	import LoginPanel from '../accounts-access/login-panel/LoginPanel.svelte';
	import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import HubHome from './HubHome.svelte';

	let { defaultPage = 'home' }: { defaultPage?: HubPageId } = $props();
	const { session } = browserContext();
</script>

<svelte:head><title>{session.actor ? 'Harness · Home' : 'Harness · Sign in'}</title></svelte:head>
{#if session.actor}
	{#key session.actor.id}<HubHome {defaultPage} />{/key}
{:else if session.status || session.error}
	<hx-main class="sign-in" aria-label="Sign in to Harness">
		<hx-div class="sign-in-inner">
			<hx-span class="sign-in-mark" role="img" aria-label="Harness"><BrandMark size={40} /></hx-span
			>
			<LoginPanel compact />
			<hx-p class="note">Use the same Google account on your phone and computer.</hx-p>
		</hx-div>
	</hx-main>
{:else}
	<hx-main aria-busy="true" aria-label="Loading Harness"></hx-main>
{/if}

<style>
	.sign-in-mark {
		color: var(--hx-color-primary);
	}
	.sign-in {
		min-height: 100dvh;
	}
	.sign-in-inner {
		display: grid;
		justify-items: center;
		gap: var(--hx-space-12);
		width: min(100%, 420px);
		margin: 0 auto;
		padding: 22vh var(--hx-space-24) var(--hx-space-40);
		text-align: center;
	}
	.note {
		margin: 0;
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
</style>
