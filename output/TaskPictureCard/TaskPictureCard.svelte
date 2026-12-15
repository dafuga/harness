<script lang="ts">
	import type { Task } from '../HubTasksPage/HubTasksPage.types';

	let { pictures, title }: { pictures: NonNullable<Task['pictures']>; title: string } = $props();
	let index = $state(0);
	let image = $state<string | null>();
	let dialog: HTMLDialogElement;
	const position = $derived(pictures.count > 1 ? ` ${index + 1} of ${pictures.count}` : '');

	$effect(() => {
		const reader = pictures;
		const selected = index;
		let current = true;
		image = undefined;
		reader.read(selected).then(
			(value) => { if (current) image = value; },
			() => { if (current) image = null; }
		);
		return () => { current = false; };
	});

	function move(step: number) {
		index = (index + step + pictures.count) % pictures.count;
	}
</script>

{#snippet controls()}
	{#if pictures.count > 1}
		<div class="controls">
			<button type="button" class="previous" aria-label="Previous picture" onclick={() => move(-1)}>‹</button>
			<span aria-live="polite">{position.trim()}</span>
			<button type="button" class="next" aria-label="Next picture" onclick={() => move(1)}>›</button>
		</div>
	{/if}
{/snippet}

{#snippet status()}
	<p role="status">{image === undefined ? 'Loading picture…' : 'Picture unavailable'}</p>
{/snippet}

<div class="task-picture-card" data-part="TaskPictureCard">
	{#if image}
		<button type="button" class="openDialog" aria-haspopup="dialog"
			aria-label={'Enlarge picture' + position + ' for ' + title}
			onclick={() => dialog.showModal()}>
			<img src={image} alt={title} onerror={() => (image = null)} />
			<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
				<path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6" />
			</svg>
		</button>
	{:else}
		{@render status()}
	{/if}
	{@render controls()}
	<dialog bind:this={dialog} aria-label={'Picture for ' + title}>
		<div class="toolbar">
			{@render controls()}
			<button type="button" class="close" onclick={() => dialog.close()}>Close</button>
		</div>
		{#if image}
			<img src={image} alt={title + position} onerror={() => (image = null)} />
		{:else}
			{@render status()}
		{/if}
	</dialog>
</div>

<style>
	.task-picture-card {
		min-width: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
	}
	button {
		font: inherit;
		color: inherit;
		background: transparent;
		cursor: pointer;
		border: 0;
		min-height: var(--hx-space-44);
		min-width: var(--hx-space-44);
		border-radius: var(--hx-radius-control);
	}
	button:hover, button:focus-visible { color: var(--hx-color-text); }
	.openDialog {
		display: grid; grid-template-columns: minmax(0, 1fr);
		justify-items: center;
		width: 100%;
		padding: 0;
		cursor: zoom-in;
	}
	img {
		display: block;
		width: 100%;
		min-width: 0;
		object-fit: contain;
	}
	.openDialog img {
		max-height: 40dvh;
		width: auto;
		max-width: 100%;
	}
	svg {
		width: var(--hx-space-20);
		height: var(--hx-space-20);
		margin-top: var(--hx-space-8);
	}
	.controls, .toolbar {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--hx-space-8);
	}
	.controls button { font-size: var(--hx-space-24); }
	.close { margin-left: auto; padding-inline: var(--hx-space-16); }
	dialog {
		color: var(--hx-color-text);
		background: var(--hx-color-surface-card);
		width: 94vw;
		max-width: 100vw;
		max-height: 100dvh;
		margin: auto;
		padding: 0;
		border: 0;
		border-radius: var(--hx-radius-panel);
	}
	dialog img { height: calc(92dvh - var(--hx-space-44)); }
	dialog::backdrop { background: var(--hx-color-shadow); }
	@media (max-width: 640px) {
		dialog { width: 100vw; border-radius: 0; }
	}
</style>
