<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pgijxbptc2 -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { getContext, onMount } from 'svelte';
	import AppearanceSettings from '$reports/components/shared-primitives/AppearanceSettings.svelte';
	import AgentSettings from '../../components/agents-providers/AgentSettings.svelte';
	import {
		nativeAccountContext,
		type NativeAccountContext
	} from '../../models/development-tooling/Environment.types';
	import { isWorkspacePath } from '../../utils/projects-sessions/workspaceRoute';
	import '../../lib/styles/workspace.css';
	import '../../lib/styles/design.css';
	const account = getContext<NativeAccountContext | undefined>(nativeAccountContext);
	const title = 'Settings';
	let back = $state('/');
	let vaultIssue = $state('');
	const openVault = async () => {
		vaultIssue = '';
		try {
			await account?.environment?.phone?.openVault?.();
		} catch (error) {
			vaultIssue = error instanceof Error ? error.message : 'The Vault could not open.';
		}
	};
	/** Only a workspace path of this app is returned to; any other address goes home. */
	function internal(from: string | null): string {
		if (!from || !/^\/(?![/\\])/.test(from)) return '/';
		try {
			const url = new URL(from, location.href);
			if (url.origin !== location.origin || url.host !== location.host) return '/';
			return isWorkspacePath(url.pathname) ? url.pathname + url.search : '/';
		} catch {
			return '/';
		}
	}
	onMount(() => {
		back = internal(new URLSearchParams(location.search).get('from'));
	});
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<hx-main class="settings-page" data-harness-view="settings">
	<hx-a class="settings-back" href={resolve(back as '/')}
		><hx-span aria-hidden="true">←</hx-span>
		{back === '/' ? 'Back to home' : 'Back to project'}</hx-a
	>
	<hx-h1>{title}</hx-h1>
	{#if account?.environment?.phone?.openVault}
		<hx-section class="settings-vault" aria-label="Vault">
			<hx-button type="button" class="settings-vault-btn" onclick={openVault}>Vault</hx-button>
			{#if vaultIssue}<hx-p class="settings-vault-error" role="alert">{vaultIssue}</hx-p>{/if}
		</hx-section>
	{/if}
	<AppearanceSettings />
	<AgentSettings />
</hx-main>

<style>
	/* The home's single centred column: a quiet way back, the title, then the settings card. */
	.settings-page {
		display: grid;
		gap: var(--hx-space-16);
		width: min(100%, 592px);
		margin: 0 auto;
		padding: max(var(--hx-space-48), calc(env(safe-area-inset-top) + var(--hx-space-12)))
			var(--hx-space-16) var(--hx-space-40);
	}
	h1 {
		margin: 0;
	}
	.settings-back {
		justify-self: start;
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-6);
		min-height: 44px;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
	}
	.settings-back:hover {
		color: var(--hx-color-text);
	}
	.settings-vault {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--hx-space-8);
	}
	.settings-vault-btn {
		min-height: 44px;
		min-width: 44px;
		padding: 0 var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font: inherit;
		cursor: pointer;
	}
	.settings-vault-error {
		margin: 0;
		color: var(--hx-color-danger);
		font-size: var(--hx-type-size-sm);
	}
</style>
