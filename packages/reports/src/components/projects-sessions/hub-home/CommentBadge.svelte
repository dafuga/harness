<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	let {
		count,
		open
	}: { count: number; open: (event: MouseEvent & { currentTarget: HTMLButtonElement }) => void } = $props();
</script>

{#if count > 0}
	<hx-button type="button" data-part="CommentBadge" aria-label={count + ' open comments'} onclick={open}>
		<hx-svg
			viewBox="0 0 24 24"
			width="16"
			height="16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			aria-hidden="true"><hx-svg-path d="M4 4h16v13H9l-5 4z" /></hx-svg
		>
		{count}
	</hx-button>
{/if}
