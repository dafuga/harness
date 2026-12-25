<!-- @harness-tier atom -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		label,
		name,
		look = 'action',
		press
	}: { label: string; name?: string; look?: 'action' | 'logout'; press?: () => void } = $props();
</script>

{#snippet button()}<hx-button
		type="button"
		class={look === 'logout' ? 'settings-logout-btn' : 'settings-action'}
		aria-label={name}
		disabled={!press}
		onclick={() => press?.()}>{label}</hx-button
	>{/snippet}
{#if look === 'logout'}<hx-div class="settings-logout">{@render button()}</hx-div>
{:else}{@render button()}{/if}
