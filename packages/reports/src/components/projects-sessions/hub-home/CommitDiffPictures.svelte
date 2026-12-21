<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import ComparePanes from '../../shared-primitives/ComparePanes.svelte';
	import type { ComparisonPane } from '../../../helpers/verification-evidence/comparisonPanes.types';
	import type { CommitPicture, CommitPicturePair, CommitPictureStatus } from './commitBuild.types';
	import { shortSha } from './commitBuildFormat';

	let {
		pictures = null,
		pictureStatus,
		pictureNote = null
	}: {
		pictures?: CommitPicturePair | null;
		pictureStatus?: CommitPictureStatus;
		pictureNote?: string | null;
	} = $props();

	const panes = $derived.by((): ComparisonPane<CommitPicture>[] => {
		const before = pictures?.before;
		const after = pictures?.after;
		if (!before && !after) return [];
		return [
			{
				key: 'before',
				side: 'before',
				phase: 'before',
				commit: before ? shortSha(before.sha) : '',
				heading: 'Before',
				role: before ? shortSha(before.sha) : 'missing',
				value: before ?? undefined,
				gap: before ? undefined : 'No picture was taken before this commit.'
			},
			{
				key: 'after',
				side: 'after',
				phase: 'after',
				commit: after ? shortSha(after.sha) : '',
				heading: 'After',
				role: after ? shortSha(after.sha) : 'missing',
				value: after ?? undefined,
				gap: after ? undefined : 'No picture was taken for this commit.'
			}
		];
	});
	const visible = $derived(
		(pictureStatus ?? (panes.length ? 'available' : 'non-visual')) !== 'non-visual'
	);
	const note = $derived(pictureNote ?? pictures?.note ?? null);
</script>

{#if visible}
	<hx-section class="cd-box">
		<hx-h3 class="cd-section-title">Before and after</hx-h3>
		{#if pictureStatus === 'first-version'}
			<hx-p class="cd-muted">This is the first version, so there is no picture before it.</hx-p>
		{:else if pictureStatus === 'missing' || !panes.length}
			<hx-p class="cd-muted">No picture was taken for this commit.</hx-p>
		{:else}
			<ComparePanes {panes} className="cd-ba" paneClass="cd-ba-pane" headings={false}>
				{#snippet children(pane)}
					{#if pane.value}
						<hx-figure class="cd-figure" class:cd-figure-old={pane.side === 'before'}>
							<hx-span class="cd-pic">
								<hx-img src={pane.value.src} alt={pane.value.alt} loading="lazy" />
								{#if pane.value.highlight}
									<hx-i
										class="cd-hl"
										style={`left:${pane.value.highlight.leftPct}%;top:${pane.value.highlight.topPct}%;width:${pane.value.highlight.widthPct ?? 36}%;height:${pane.value.highlight.heightPct ?? 26}%`}
									></hx-i>
								{/if}
							</hx-span>
							<hx-figcaption class="cd-muted"
								>{pane.heading} · {shortSha(pane.value.sha)}</hx-figcaption
							>
						</hx-figure>
					{/if}
				{/snippet}
			</ComparePanes>
			{#if note}<hx-p class="cd-note">{note}</hx-p>{/if}
		{/if}
	</hx-section>
{/if}
