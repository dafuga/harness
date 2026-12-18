<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import FeedbackWidget from '../../built/components/feedback/FeedbackWidget.svelte';
	import type { FeedbackSubmission } from '../../built/components/feedback/FeedbackWidget.types';
	import { buildFeedbackRequest } from './hubFeedbackState';

	let { docked = true }: { docked?: boolean } = $props();
	let viewportWidth = $state(1440);
	let panelOpen = $state(false);

	function syncViewportAndDialogs() {
		if (typeof window === 'undefined') return;
		viewportWidth = window.innerWidth;
		panelOpen = Boolean(document.querySelector('dialog[open]'));
	}

	onMount(() => {
		syncViewportAndDialogs();
		window.addEventListener('resize', syncViewportAndDialogs);
		const observer = new MutationObserver(syncViewportAndDialogs);
		observer.observe(document.body, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['open']
		});
		return () => {
			window.removeEventListener('resize', syncViewportAndDialogs);
			observer.disconnect();
		};
	});

	async function submitFeedback(payload: FeedbackSubmission) {
		const req = buildFeedbackRequest(payload);
		const res = await fetch(req.url, {
			method: req.method,
			headers: req.headers,
			body: req.body
		});
		if (!res.ok) throw new Error(`Feedback submit failed (${res.status})`);
	}
</script>

<!-- Bottom clearance band so floating buttons never cover lower page actions on 390px phones. -->
<hx-div class="hf-band" aria-hidden="true"></hx-div>
<hx-div class="hf-dock" data-docked={docked ? 'true' : 'false'}>
	<FeedbackWidget
		route={page.url.pathname}
		{viewportWidth}
		{panelOpen}
		onSubmit={submitFeedback}
	/>
</hx-div>

<style>
	.hf-band {
		height: var(--hx-space-64);
	}
	.hf-dock {
		position: fixed;
		left: var(--hx-space-24);
		bottom: var(--hx-space-16);
		z-index: var(--hx-layer-popover);
	}
	:global(body:has(dialog[open])) .hf-dock :global(.hx-feedback-trigger) {
		visibility: hidden;
	}
	@media (max-width: 560px) {
		.hf-dock[data-docked='true'] {
			left: var(--hx-space-16);
			bottom: calc(var(--hh-dock-band, var(--hx-space-64)) + var(--hx-space-8));
		}
		.hf-dock[data-docked='false'] {
			left: var(--hx-space-16);
			bottom: var(--hx-space-16);
		}
	}
</style>
