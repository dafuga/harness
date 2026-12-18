<script module lang="ts">
	export const example = {
		open: true,
		panelOpen: false,
		sampleMode: true,
		route: '/projects/harness',
		viewportWidth: 390,
		theme: 'dark' as const,
		statusMessage: 'Screenshot ready to send.'
	};
</script>

<script lang="ts">
	import FeedbackDialog from './FeedbackDialog.svelte';
	import type { FeedbackWidgetProps } from './FeedbackWidget.types';

	let {
		open = false,
		panelOpen = false,
		sampleMode = false,
		route = '/',
		viewportWidth = 1440,
		theme = 'dark',
		revision,
		statusMessage = '',
		errorMessage = '',
		onOpenChange,
		onSubmit
	}: FeedbackWidgetProps = $props();

	let openOverride = $state<boolean | null>(null);
	let isOpen = $derived(openOverride ?? open);
	let showFloatingTrigger = $derived(!isOpen && !panelOpen);

	function setOpen(next: boolean) {
		openOverride = next;
		onOpenChange?.(next);
	}
</script>

{#if showFloatingTrigger}
	<button
		type="button"
		class="hx-feedback-trigger"
		aria-label="Open feedback"
		onclick={() => setOpen(true)}
	>
		<span>Feedback</span>
	</button>
{/if}

{#if isOpen}
	<FeedbackDialog
		{sampleMode}
		{route}
		{viewportWidth}
		{theme}
		{revision}
		{statusMessage}
		{errorMessage}
		onClose={() => setOpen(false)}
		{onSubmit}
	/>
{/if}

<style>
	.hx-feedback-trigger {
		min-width: var(--hx-space-44);
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		box-shadow: var(--hx-shadow-float);
		cursor: pointer;
	}
</style>
