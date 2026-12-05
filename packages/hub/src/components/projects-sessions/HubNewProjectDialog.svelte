<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_u3luxqbbgo -->
<script module lang="ts">
	export const example = { open: false };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import DialogFrame from '../shared-primitives/DialogFrame.svelte';
	import PageHeaderActions from '../shared-primitives/PageHeaderActions.svelte';

	let { open, onClose, children }: { open: boolean; onClose?: () => void; children?: Snippet } =
		$props();
	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (open && dialog && !dialog.open) dialog.showModal();
	});
</script>

{#snippet close()}
	<PageHeaderActions variant="new-project-dialog" closeLabel="Close" {onClose} />
{/snippet}

{#if open}
	<hx-dialog
		bind:this={dialog}
		class="new-project-dialog"
		aria-label="New project"
		data-harness-component="hub-new-project-dialog"
		oncancel={(event) => {
			event.preventDefault();
			onClose?.();
		}}
		onclick={(event) => {
			if (event.target === dialog) onClose?.();
		}}
	>
		<hx-div class="new-project-grab" aria-hidden="true"></hx-div>
		<DialogFrame title="New project" variant="hubNewProjectDialog" actions={close}>
			{@render children?.()}
		</DialogFrame>
	</hx-dialog>
{/if}

<style>
	.new-project-dialog {
		width: min(520px, calc(100vw - 32px));
		max-width: none;
		max-height: calc(100dvh - 32px);
		padding: 0;
		border: 0;
		border-radius: 14px;
		background: var(--hx-color-surface);
		box-shadow: var(--hx-shadow-dialog);
		overflow: hidden;
	}
	.new-project-dialog[open] {
		display: flex;
		flex-direction: column;
	}
	.new-project-dialog::backdrop {
		background: color-mix(in srgb, var(--hx-color-text) 35%, transparent);
	}
	:global(html[data-theme='dark']) .new-project-dialog::backdrop {
		background: color-mix(in srgb, var(--hx-color-background) 65%, transparent);
	}
	.new-project-grab {
		display: none;
	}
	.new-project-dialog :global(.dialog-frame) {
		flex: 1 1 auto;
		height: auto;
		min-height: 0;
	}
	.new-project-dialog :global(.dialog-frame-body) {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
	}
	@media (max-width: 600px) {
		.new-project-dialog {
			width: 100%;
			height: 100dvh;
			max-height: none;
			margin: 0;
			border-radius: 0;
		}
		.new-project-grab {
			display: block;
			flex: none;
			width: 40px;
			height: 5px;
			margin: 8px auto 0;
			border-radius: 3px;
			background: var(--hx-color-border-strong);
		}
		.new-project-dialog :global(.dialog-frame) {
			width: 100%;
			border: 0;
			border-radius: 0;
		}
	}
</style>
