<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_rperjqxhmn -->
<script lang="ts">
	import Card from '../../explorer-ui/explorer-kit/Card.svelte';
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import EmptyState from '../../explorer-ui/explorer-kit/EmptyState.svelte';
	import ComparePanes from '../../shared-primitives/ComparePanes.svelte';
	import ListRow from './ListRow.svelte';
	import type { ComparisonPane } from '../../../helpers/verification-evidence/comparisonPanes.types';
	import type { DesignMatchDifference, DesignMatchViewData } from './designMatch.types';
	import './DesignMatchView.css';

	let {
		data,
		onApproveAll,
		onRejectAll,
		onUndoApproval,
		onComment,
		onOpenPart
	}: {
		/** The real app at one commit compared with the latest prototype. */
		data: DesignMatchViewData;
		/** Each button shows only when its callback is given. */
		onApproveAll?: () => void;
		onRejectAll?: () => void;
		onUndoApproval?: () => void;
		onComment?: () => void;
		/** Opens a part of a page; rows are plain text without it. */
		onOpenPart?: (partId: string) => void;
	} = $props();

	let view = $state<'side' | 'overlay'>('side');

	const numbered = $derived(data.differences.map((difference, i) => ({ difference, n: i + 1 })));
	const pending = $derived(numbered.filter(({ difference }) => difference.state !== 'approved'));
	const approved = $derived(numbered.filter(({ difference }) => difference.state === 'approved'));
	const open = $derived(numbered.filter(({ difference }) => difference.state === 'open').length);
	const tone = $derived(data.matchPercent >= 95 ? 'ok' : data.matchPercent < 85 ? 'err' : 'warn');

	const pane = (side: 'before' | 'after', heading: string, value?: string | null) =>
		({
			key: side,
			side,
			phase: side,
			commit: data.commit,
			heading,
			role: heading,
			value: value ?? undefined,
			gap: undefined
		}) satisfies ComparisonPane<string>;
	const panes = $derived([
		pane('before', 'Prototype', data.prototypeImage),
		pane('after', `Real app · ${data.commit}`, data.appImage)
	]);
	const ICONS = {
		ok: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm-3.5 8.7 2.4 2.4 4.6-5',
		x: 'M6 6l12 12M18 6 6 18'
	};
	const count = (n: number) => `${n} ${n === 1 ? 'difference' : 'differences'}`;
</script>

{#snippet icon(name: keyof typeof ICONS)}
	<hx-svg
		class="dmv-icon"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		aria-hidden="true"><hx-svg-path d={ICONS[name]} /></hx-svg
	>
{/snippet}

{#snippet marks()}
	{#each numbered as { difference, n } (difference.id)}
		{#if difference.state !== 'rejected'}
			<hx-span
				class="dmv-mark {difference.state}"
				style:left="{difference.box[0]}%"
				style:top="{difference.box[1]}%"
				style:width="{difference.box[2]}%"
				style:height="{difference.box[3]}%"><hx-strong>{n}</hx-strong></hx-span
			>
		{/if}
	{/each}
{/snippet}

{#snippet row(difference: DesignMatchDifference, n: number)}
	<hx-div class="dmv-row">
		<hx-span class="dmv-pin {difference.state}">{n}</hx-span>
		<ListRow
			title={difference.what}
			quietLine={difference.state === 'approved'
				? (difference.approval ?? 'Approved')
				: `${difference.part} · ${difference.areaPercent}% of its pixels${difference.state === 'rejected' ? ' · sent to the agent to fix' : ''}`}
		/>
		{#if difference.state === 'rejected'}<Pill variant="compact" tone="err">Rejected</Pill>{/if}
		{#if difference.state === 'approved'}<Pill variant="compact" tone="ok">Approved</Pill>{/if}
	</hx-div>
{/snippet}

<Card
	as="section"
	variant="module"
	tone="dmv"
	label="Design match vs prototype"
	component="design-match-view"
>
	<hx-div class="dmv-head">
		<hx-h3>Design match vs prototype</hx-h3>
		<hx-strong class="dmv-score {tone}">{data.matchPercent}%</hx-strong>
	</hx-div>
	<hx-p class="dmv-quiet dmv-intro">
		Real app at <hx-code>{data.commit}</hx-code> against the latest prototype. {data.pixelPercent}% of
		the pixels match{approved.length
			? `, ${data.matchPercent}% counting ${approved.length} approved ${approved.length === 1 ? 'difference' : 'differences'}`
			: ''}.
	</hx-p>
	<hx-div class="dmv-views" role="group" aria-label="View">
		<hx-button type="button" aria-pressed={view === 'side'} onclick={() => (view = 'side')}
			>Side by side</hx-button
		>
		<hx-button type="button" aria-pressed={view === 'overlay'} onclick={() => (view = 'overlay')}
			>Diff overlay</hx-button
		>
	</hx-div>
	{#if view === 'side'}
		<ComparePanes {panes} className="dmv-panes" paneClass="dmv-pane" headings={false}>
			{#snippet children(shown: ComparisonPane<string>)}
				<hx-figure class="dmv-figure">
					<hx-div class="dmv-picture">
						{#if shown.value}<hx-img src={shown.value} alt={shown.heading} />
						{:else}<hx-div class="dmv-empty"><EmptyState>No picture yet</EmptyState></hx-div>{/if}
						{#if shown.side === 'after'}{@render marks()}{/if}
					</hx-div>
					<hx-figcaption>{shown.heading}</hx-figcaption>
				</hx-figure>
			{/snippet}
		</ComparePanes>
	{:else}
		<hx-figure class="dmv-figure">
			<hx-div class="dmv-picture">
				{#if data.prototypeImage && data.appImage}
					<hx-img src={data.prototypeImage} alt="Prototype and real app, one over the other" />
					<hx-img class="dmv-over" src={data.appImage} alt="" aria-hidden="true" />
				{:else}<hx-div class="dmv-empty"><EmptyState>No picture yet</EmptyState></hx-div>{/if}
				{@render marks()}
			</hx-div>
			<hx-figcaption>Differences marked. Black means the same.</hx-figcaption>
		</hx-figure>
	{/if}
	{#if data.parts?.length}
		<hx-h4>By part</hx-h4>
		<hx-div class="dmv-parts">
			{#each data.parts as part (part.id)}
				<hx-div class="dmv-row">
					<ListRow
						title={part.label}
						quietLine={part.differences
							? `${count(part.differences)} to decide`
							: 'Matches the prototype'}
						open={onOpenPart ? () => onOpenPart(part.id) : undefined}
					/>
					{#if part.layout}<Pill variant="compact" tone={part.differences ? 'warn' : 'ok'}
							>{part.differences ? 'Check' : 'Matches'}</Pill
						>{/if}
				</hx-div>
			{/each}
		</hx-div>
	{/if}
	<hx-h4 class="dmv-open">{open ? `${count(open)} to decide` : 'No open differences'}</hx-h4>
	<hx-div>
		{#each pending as { difference, n } (difference.id)}
			{@render row(difference, n)}
		{:else}
			<EmptyState>Everything either matches or is approved.</EmptyState>
		{/each}
	</hx-div>
	{#if open && (onApproveAll || onRejectAll)}
		<hx-div class="dmv-actions">
			{#if onApproveAll}<hx-button type="button" class="dmv-btn dmv-primary" onclick={onApproveAll}
					>{@render icon('ok')}{open > 1 ? `Approve all ${open}` : 'Approve it'}</hx-button
				>{/if}
			{#if onRejectAll}<hx-button type="button" class="dmv-btn" onclick={onRejectAll}
					>{@render icon('x')}{open > 1 ? 'Reject all' : 'Reject'}</hx-button
				>{/if}
		</hx-div>
		<hx-p class="dmv-quiet">
			One choice for all differences.{#if onComment}{' '}To get a specific part fixed, <hx-button
					type="button"
					class="dmv-link"
					onclick={onComment}>leave a comment</hx-button
				>.{/if}
		</hx-p>
	{/if}
	{#if approved.length}
		<hx-div class="dmv-head">
			<hx-h4>Approved differences</hx-h4>
			{#if onUndoApproval}<hx-button type="button" class="dmv-btn" onclick={onUndoApproval}
					>Undo approval</hx-button
				>{/if}
		</hx-div>
		<hx-div>
			{#each approved as { difference, n } (difference.id)}
				{@render row(difference, n)}
			{/each}
		</hx-div>
	{/if}
</Card>
