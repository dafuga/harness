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
	<hx-span class="thumbnail" aria-hidden="true"
		>{#if picture}<hx-img src={picture} alt="" loading="lazy" />{:else}<hx-span class="placeholder"
			></hx-span>{/if}</hx-span
	>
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
	.thumbnail {
		display: grid;
		grid-template: minmax(0, 1fr) / minmax(0, 1fr);
		place-items: center;
		flex: none;
		width: 3rem;
		height: 3rem;
	}
	.placeholder {
		width: 2rem;
		height: 2rem;
		background: var(--hx-color-background);
		border: 1px solid var(--hx-color-border);
		border-radius: var(--hx-space-6);
	}
	img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
</style>
