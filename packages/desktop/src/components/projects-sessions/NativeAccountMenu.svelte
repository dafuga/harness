<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_nam3kq7r2d -->
<script lang="ts">
	import { resolve } from '$app/paths';

	let {
		surface,
		devices,
		openVault,
		vaultPending = 0,
		signOut
	}: {
		surface: 'mac' | 'phone';
		/** Opens the linked devices on the Mac, or the connection to the computer on the iPhone. */
		devices?: () => void;
		/** Opens the native Credential Vault when the shell ships it. */
		openVault?: () => void;
		vaultPending?: number;
		signOut: () => void;
	} = $props();
</script>

<hx-p class="native-account-status">Signed in with Google</hx-p>
{#if openVault}
	<hx-button type="button" class="po-action" onclick={openVault}>
		Vault{#if vaultPending > 0}<hx-span class="hs-badge">{vaultPending}</hx-span>{/if}
	</hx-button>
{/if}
{#if devices}
	<hx-button type="button" class="po-action" aria-haspopup="dialog" onclick={devices}>
		{surface === 'mac' ? 'Linked devices' : 'Connection'}
	</hx-button>
{/if}
{#if surface === 'phone'}
	<hx-a class="po-action" href={resolve('/tracker')}>Needs you inbox</hx-a>
	<hx-a class="po-action" href={resolve('/tracker') + '?view=work'} data-sveltekit-reload
		>Plans and schedule</hx-a
	>
{/if}
<hx-a class="po-action" href={resolve('/settings' as '/')}>Settings</hx-a>
<hx-button type="button" class="po-action" onclick={signOut}>Sign out</hx-button>

<style>
	.native-account-status {
		margin-block-end: var(--hx-space-8);
		color: var(--hx-color-text-supporting);
		white-space: nowrap;
	}
	/** Each entry keeps to one line, so the menu's rows read alike. */
	.po-action {
		justify-content: center;
		white-space: nowrap;
	}
</style>
