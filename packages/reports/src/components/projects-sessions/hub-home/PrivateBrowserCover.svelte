<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import { coverWords } from './PrivateBrowserViewer';
	import type { PrivateBrowserViewerView } from './PrivateBrowserViewer.types';

	let {
		view,
		computerName,
		onRetry,
		onClose
	}: {
		view: PrivateBrowserViewerView;
		computerName: string;
		onRetry: () => void;
		onClose: () => void;
	} = $props();

	const words = $derived(coverWords(view, computerName));
</script>

<hx-div class="pb-cover" role="status" data-part="PrivateBrowserCover">
	{#if words.icon === 'wait'}
		<hx-span class="pb-spin" aria-hidden="true"></hx-span>
	{:else}
		<HarnessIcon name={words.icon} size={30} />
	{/if}
	<hx-h2>{words.title}</hx-h2>
	{#if words.text}<hx-p>{words.text}</hx-p>{/if}
	{#if view.code}
		<hx-strong class="pb-code">{view.code.slice(0, 3)} {view.code.slice(3)}</hx-strong>
	{/if}
	{#if view.state === 'offline'}
		<hx-button type="button" class="pb-main" onclick={onRetry}>Try again</hx-button>
	{:else if view.state === 'ended'}
		<hx-button type="button" class="pb-main" onclick={onClose}>Back to browsers</hx-button>
	{/if}
</hx-div>
