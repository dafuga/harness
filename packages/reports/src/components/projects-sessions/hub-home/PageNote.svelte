<!-- @harness-tier atom -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		text,
		look = 'subtitle'
	}: { text: string; look?: 'subtitle' | 'alert' | 'failure' | 'pill' | 'chevron' } = $props();
</script>

{#if look === 'pill'}<hx-span class="settings-pill">{text}</hx-span>
{:else if look === 'chevron'}<hx-span class="settings-chevron" aria-hidden="true">›</hx-span>
{:else if look === 'subtitle'}<hx-p class="settings-sub">{text}</hx-p>
{:else}<hx-p class={look === 'alert' ? 'settings-alert' : 'page-failure'} role="alert">{text}</hx-p
	>{/if}

<style>
	.page-failure {
		max-width: 720px;
		margin: 0 0 var(--hx-space-12);
		color: var(--hx-color-error);
		font-size: var(--hx-type-size-sm);
	}
</style>
