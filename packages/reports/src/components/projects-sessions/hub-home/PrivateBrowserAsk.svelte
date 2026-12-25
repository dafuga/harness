<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { askWords } from './PrivateBrowserViewer';
	import type { PrivateBrowserAskKind } from './PrivateBrowserViewer.types';

	let {
		kind,
		onYes,
		onNo
	}: { kind: PrivateBrowserAskKind; onYes: () => void; onNo: () => void } = $props();
	let dialog = $state<HTMLDialogElement>();
	const words = $derived(askWords[kind]);
	$effect(() => {
		if (dialog && !dialog.open) dialog.showModal();
	});
</script>

<hx-dialog bind:this={dialog} class="pb-ask" aria-labelledby="pb-ask-title" onclose={onNo}>
	<hx-h2 id="pb-ask-title">{words.title}</hx-h2>
	<hx-p>{words.text}</hx-p>
	<hx-div class="pb-row">
		<hx-button type="button" class="pb-main" onclick={onYes}>{words.yes}</hx-button>
		<hx-button type="button" onclick={onNo}>Cancel</hx-button>
	</hx-div>
</hx-dialog>
