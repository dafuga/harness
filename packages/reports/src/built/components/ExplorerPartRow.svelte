<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../components/shared-primitives/atoms -->
<script lang="ts">
	let {
		href,
		title,
		summary,
		picture,
		caption
	}: { href: string; title: string; summary: string; picture?: string; caption?: string } =
		$props();
</script>

<hx-a class="part-row" {href}>
	{#if picture}<hx-img src={picture} alt={caption ?? ''} loading="lazy" />{/if}
	<hx-span class="copy">
		<hx-strong>{title}</hx-strong>
		<hx-span class="purpose" title={summary}>{summary}</hx-span>
		{#if caption}<hx-span class="date">{caption}</hx-span>{/if}
	</hx-span>
</hx-a>

<style>
	.part-row {
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		padding: var(--hx-space-12) var(--hx-space-16);
		border: 1px solid var(--hx-color-border);
		border-radius: var(--hx-space-12);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		text-decoration: none;
		min-width: 0;
	}
	.part-row:focus-visible,
	.part-row:hover {
		border-color: var(--hx-color-primary-line);
	}
	.copy {
		display: grid;
		gap: var(--hx-space-4);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.purpose {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--hx-color-text-supporting);
	}
	.date {
		color: var(--hx-color-text-muted);
		font-size: smaller;
	}
	img {
		width: 20%;
		max-width: 7rem;
		height: 5rem;
		object-fit: contain;
	}
</style>
