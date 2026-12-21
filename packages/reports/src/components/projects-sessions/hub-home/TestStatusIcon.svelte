<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		word,
		spinning = false
	}: {
		/** Prototype test word: ok, fail, stale, or run. */
		word: 'ok' | 'fail' | 'stale' | 'run';
		spinning?: boolean;
	} = $props();
</script>

<hx-span class="tsi-icon" aria-hidden="true">
	{#if word === 'ok'}
		<hx-svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			stroke-linejoin="round"
			><hx-svg-circle cx="12" cy="12" r="8.5" /><hx-svg-path d="m8.5 12.2 2.4 2.4 4.6-5" /></hx-svg
		>
	{:else if word === 'fail'}
		<hx-svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"><hx-svg-path d="M6 6l12 12M18 6 6 18" /></hx-svg
		>
	{:else if word === 'stale'}
		<hx-svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			><hx-svg-circle cx="12" cy="12" r="8.5" /><hx-svg-path d="M12 7.5V12l3 2" /></hx-svg
		>
	{:else}
		<hx-svg
			class={spinning ? 'tsi-spin' : undefined}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"><hx-svg-path d="M12 3.5a8.5 8.5 0 1 1-8.5 8.5" /></hx-svg
		>
	{/if}
</hx-span>

<style>
	.tsi-icon {
		display: inline-flex;
		flex: none;
		width: var(--hx-space-14);
		height: var(--hx-space-14);
	}
	.tsi-icon svg {
		width: 100%;
		height: 100%;
	}
	.tsi-spin {
		animation: tsi-rot var(--hx-motion-spin) var(--hx-motion-linear) infinite;
	}
	@keyframes tsi-rot {
		to {
			transform: rotate(1turn);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tsi-spin {
			animation: none;
		}
	}
</style>
