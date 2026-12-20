<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		diffChips,
		type DiffLine,
		type PartHistoryEntry
	} from '$reports/lib/projects-sessions/hub-home/partHistory';
	import { timeAgo } from '../../../utils/reports-media/timeAgo';
	let {
		entries,
		loadDiff,
		emptyText = 'No recorded change for this part yet.'
	}: {
		/** Recorded revisions of the part, newest first. */
		entries: PartHistoryEntry[];
		/** Reads the text diff of one entry against the previous one, when text is available. */
		loadDiff?: (
			entry: PartHistoryEntry,
			previous: PartHistoryEntry
		) => Promise<DiffLine[] | undefined>;
		/** Shown instead of entries while loading, after a failed read, or when none are recorded. */
		emptyText?: string;
	} = $props();
	type DiffState = DiffLine[] | 'loading' | 'error';
	let diffs = $state<Record<string, DiffState>>({});
	function short(revision: string): string {
		return revision.length > 12 ? revision.slice(0, 8) : revision;
	}
	function when(at: string | null): string {
		return at ? ` · ${timeAgo(at, Date.now(), 'always')}` : '';
	}
	async function read(entry: PartHistoryEntry, previous: PartHistoryEntry) {
		if (!loadDiff || diffs[entry.id]) return;
		diffs = { ...diffs, [entry.id]: 'loading' };
		try {
			const lines = await loadDiff(entry, previous);
			diffs = { ...diffs, [entry.id]: lines ?? 'error' };
		} catch {
			diffs = { ...diffs, [entry.id]: 'error' };
		}
	}
	function opened(event: Event, entry: PartHistoryEntry, previous: PartHistoryEntry) {
		if ((event.currentTarget as HTMLDetailsElement).open) void read(entry, previous);
	}
</script>

<hx-section
	class="pd-box ph-box"
	aria-label="History"
	data-part="PartHistory"
	data-harness-component="part-history"
>
	<hx-h3>History</hx-h3>
	{#if !entries.length}
		<hx-p class="ph-mut" role="status">{emptyText}</hx-p>
	{:else}
		<hx-ol class="ph-list">
			{#each entries as entry, index (entry.id)}
				{@const previous = entries[index + 1]}
				<hx-li>
					{#if entry.current || !previous}
						<hx-p class="ph-row">
							{#if entry.current}<hx-span class="ph-now">Current</hx-span><hx-span
									aria-hidden="true"
								>
									·
								</hx-span>{/if}{entry.label}{when(entry.at)}
						</hx-p>
					{:else}
						{@const chips = diffChips(entry, previous)}
						{@const diff = diffs[entry.id]}
						<hx-details ontoggle={(e) => opened(e, entry, previous)}>
							<hx-summary class="ph-row">
								{short(entry.revision)}{when(entry.at)}{#if chips.length}<hx-span class="ph-mut">
										· {chips.join(' · ')}</hx-span
									>{/if}
							</hx-summary>
							{#if !loadDiff}
								<hx-p class="ph-mut">Text diff unavailable for this revision.</hx-p>
							{:else if diff === 'loading'}
								<hx-p class="ph-mut" role="status">Reading diff…</hx-p>
							{:else if !Array.isArray(diff)}
								<hx-p class="ph-mut">Text diff unavailable for this revision.</hx-p>
							{:else}
								<hx-pre class="ph-diff" aria-label={`Diff of ${short(entry.revision)}`}
									>{#each diff as line, i (i)}<hx-span class="ph-{line.kind}"
											>{line.kind === 'add'
												? '+ '
												: line.kind === 'del'
													? '− '
													: '  '}{line.text}{'\n'}</hx-span
										>{/each}</hx-pre
								>
							{/if}
						</hx-details>
					{/if}
				</hx-li>
			{/each}
		</hx-ol>
	{/if}
</hx-section>

<style>
	.ph-box {
		display: grid;
		gap: 8px;
		padding: 14px;
		border: 1px solid var(--oh-line, var(--hx-color-border));
		border-radius: 14px;
		background: var(--oh-card, var(--hx-color-surface-raised));
	}
	.ph-box h3,
	.ph-box p {
		margin: 0;
	}
	.ph-mut {
		color: var(--oh-muted, var(--hx-color-text-muted));
		font-size: 13px;
	}
	.ph-list {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.ph-row {
		font-size: 13.5px;
		overflow-wrap: anywhere;
	}
	.ph-now {
		font-weight: 650;
	}
	.ph-diff {
		margin: 8px 0 0;
		padding: 10px;
		border-radius: 10px;
		background: var(--oh-line, var(--hx-color-border));
		font-family: ui-monospace, Menlo, monospace;
		font-size: 12px;
		line-height: 1.5;
		overflow-x: auto;
		white-space: pre;
	}
	.ph-same {
		color: var(--oh-muted, var(--hx-color-text-muted));
	}
	.ph-add {
		color: var(--oh-info, #73b7ff);
	}
	.ph-del {
		color: var(--oh-warn, #f3c33b);
	}
</style>
