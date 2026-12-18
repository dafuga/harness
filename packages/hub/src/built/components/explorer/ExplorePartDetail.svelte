<script lang="ts">
	import type { ExplorerUiPartSummary } from '../../../lib/explorer/readLiveProjectParts.types';

	let { part }: { part: ExplorerUiPartSummary } = $props();
</script>

<aside class="epd-panel" aria-label="{part.name} details">
	<header class="epd-head">
		<h2>{part.name}</h2>
		<span class="epd-pill">{part.status}</span>
	</header>
	<p class="epd-meta">Source: {part.path}</p>
	<p class="epd-meta">
		Group: {part.group} · Used by: {part.usedBy.join(', ') || 'Top-level route'}
	</p>

	{#if part.contract}
		<ul class="epd-contract">
			<li>
				<span class="epd-label">Inputs</span>
				<span class="epd-val">{part.contract.inputs.join(', ') || 'None'}</span>
			</li>
			<li>
				<span class="epd-label">Outputs</span>
				<span class="epd-val">{part.contract.outputs.join(', ') || 'None'}</span>
			</li>
			<li>
				<span class="epd-label">States</span>
				<span class="epd-val">{part.contract.states.join(', ') || 'Default'}</span>
			</li>
			<li>
				<span class="epd-label">Errors</span>
				<span class="epd-val">{part.contract.errors.join(', ') || 'None declared'}</span>
			</li>
		</ul>
	{/if}

	{#if part.screenshots?.desktop || part.screenshots?.phone}
		<div class="epd-shots">
			{#if part.screenshots.desktop}
				<figure class="epd-shot">
					<figcaption>Desktop (1440px dark)</figcaption>
					<img src={part.screenshots.desktop} alt="{part.name} desktop dark screenshot" />
				</figure>
			{/if}
			{#if part.screenshots.phone}
				<figure class="epd-shot">
					<figcaption>Phone (390px dark)</figcaption>
					<img src={part.screenshots.phone} alt="{part.name} phone dark screenshot" />
				</figure>
			{/if}
		</div>
	{/if}
</aside>

<style>
	.epd-panel {
		display: grid;
		gap: var(--hx-space-12);
		padding: var(--hx-space-16);
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text);
	}
	.epd-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.epd-head h2 {
		margin: 0;
		font-size: var(--hx-type-size-lg);
	}
	.epd-pill {
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-success-soft);
		color: var(--hx-color-success);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
	}
	.epd-meta {
		margin: 0;
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
	.epd-contract {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
		gap: var(--hx-space-10);
		margin: 0;
		padding: var(--hx-space-12);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-surface);
	}
	.epd-contract li {
		display: grid;
		gap: var(--hx-space-4);
	}
	.epd-label {
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-text-muted);
	}
	.epd-val {
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text);
	}
	.epd-shots {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: var(--hx-space-12);
	}
	.epd-shot {
		margin: 0;
		display: grid;
		gap: var(--hx-space-6);
	}
	.epd-shot figcaption {
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
	.epd-shot img {
		width: 100%;
		height: auto;
		border-radius: var(--hx-radius-small);
		border: var(--hx-border-thin) solid var(--hx-color-border);
	}
</style>
