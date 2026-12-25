<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { BrowserFacts } from '../../../../../remote/src/models/networking-security/RemoteBrowser.types';
	import type {
		PrivateBrowserListItem,
		PrivateBrowserViewerState
	} from './PrivateBrowserViewer.types';
	import PrivateBrowserViewer from './PrivateBrowserViewer.svelte';

	let {
		sessions,
		selected,
		closed,
		statechanged,
		ended
	}: {
		sessions: (PrivateBrowserListItem & BrowserFacts)[];
		selected: string;
		closed: (value: '') => void;
		statechanged: (state: PrivateBrowserViewerState) => void;
		ended: (saved: boolean) => void;
	} = $props();

	const item = $derived(
		sessions.find((row) => row.sessionId === selected && row.online && row.state)
	);
	let dialog = $state<HTMLDialogElement>();
	$effect(() => {
		if (dialog && !dialog.open) dialog.showModal();
	});
</script>

{#if item}
	<hx-dialog bind:this={dialog} aria-label={item.title} oncancel={() => closed('')}>
		<PrivateBrowserViewer
			hostId={item.hostId}
			sessionId={item.sessionId}
			title={item.title}
			computerName={item.computerName}
			taskTitle={item.taskTitle}
			agentName={item.agentName}
			{closed}
			{statechanged}
			{ended}
		/>
	</hx-dialog>
{/if}

<style>
	dialog {
		width: 100%;
		height: 100dvh;
		max-width: none;
		max-height: none;
		border: 0;
		padding: 0;
		margin: 0;
		background: var(--hx-color-surface-raised);
	}
</style>
