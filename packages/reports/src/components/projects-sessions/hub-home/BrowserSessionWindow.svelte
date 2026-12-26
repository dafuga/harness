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
		canUseSavedCard = false,
		cardStatus = '',
		onUseSavedCard,
		onHandBack,
		closed,
		statechanged,
		ended
	}: {
		sessions: (PrivateBrowserListItem & BrowserFacts)[];
		selected: string;
		canUseSavedCard?: boolean;
		cardStatus?: string;
		onUseSavedCard?: () => void;
		onHandBack?: () => void;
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
			{canUseSavedCard}
			{cardStatus}
			{onUseSavedCard}
			{onHandBack}
			{closed}
			{statechanged}
			{ended}
		/>
	</hx-dialog>
{/if}

<style>
	dialog {
		--inset: var(--hx-space-14);
		width: calc(100% - 2 * var(--inset));
		height: calc(100dvh - 2 * var(--inset));
		max-width: none;
		max-height: none;
		border: 0;
		padding: 0;
		margin: auto;
		overflow: hidden;
		border-radius: var(--hx-radius-dialog);
		box-shadow: var(--hx-shadow-dialog);
		background: var(--hx-color-surface-raised);
	}
	dialog::backdrop {
		background: var(--hx-color-hub-scrim);
	}
	@media (max-width: 640px) {
		dialog {
			--inset: 0px;
			border-radius: 0;
		}
	}
</style>
