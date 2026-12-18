<script module lang="ts">
	export const example = {
		title: 'Review Explore dark screenshots',
		taskId: 'demo-2'
	};
</script>

<script lang="ts">
	let {
		taskId,
		title,
		onUndo
	}: {
		taskId: string;
		title: string;
		onUndo?: (taskId: string) => void;
	} = $props();
</script>

<div class="duet-undo-toast" role="status">
	<span>Marked done: {title}</span>
	<button type="button" onclick={() => onUndo?.(taskId)}>Undo</button>
</div>

<style>
	.duet-undo-toast {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-10);
		min-height: var(--hx-space-48);
		padding: 0 var(--hx-space-16);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-inverse);
		color: var(--hx-color-inverse-text);
		font-size: var(--hx-type-size-sm);
		box-shadow: var(--hx-shadow-float);
	}

	.duet-undo-toast button {
		min-height: var(--hx-space-44);
		border: 0;
		background: transparent;
		color: inherit;
		font-weight: var(--hx-style-weight-bold);
		cursor: pointer;
	}
</style>
