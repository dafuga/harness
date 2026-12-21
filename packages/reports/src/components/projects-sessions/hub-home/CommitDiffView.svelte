<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import CommitDiffChecks from './CommitDiffChecks.svelte';
	import CommitDiffPictures from './CommitDiffPictures.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import type { CommitDiffViewProps } from './commitBuild.types';
	import { formatCommitMeta, pluralLabel, safeExternalUrl, shortSha } from './commitBuildFormat';
	import './CommitDiffView.css';
	import './CommitDiffSections.css';

	let {
		data,
		onOpenCommit,
		onComparePrevious,
		onBackToHistory,
		onOpenPr,
		onOpenNearestMain
	}: CommitDiffViewProps = $props();

	const isRange = $derived(data.mode === 'range' && data.fromCommit != null);
	const addedTotal = $derived(
		data.addedTotal ?? data.files.reduce((sum, file) => sum + file.added, 0)
	);
	const removedTotal = $derived(
		data.removedTotal ?? data.files.reduce((sum, file) => sum + file.removed, 0)
	);
	const diffBlocks = $derived(data.files.filter((file) => file.lines && file.lines.length > 0));
	const commitPrUrl = $derived(safeExternalUrl(data.commit.prUrl));
</script>

<hx-div class="cd-root" data-part="CommitDiffView" data-harness-component="commit-diff-view">
	{#if data.detached}
		<hx-section class="cd-box">
			<EmptyMessage text="This commit is no longer on any branch." />
			{#if data.nearestMainSha && onOpenNearestMain}
				<hx-button
					type="button"
					class="cd-btn"
					onclick={() => onOpenNearestMain?.(data.nearestMainSha ?? '')}
				>
					Open nearest on main ({shortSha(data.nearestMainSha)})
				</hx-button>
			{/if}
		</hx-section>
	{:else}
		<hx-div class="cd-head">
			{#if isRange && data.fromCommit}
				<hx-h1 class="cd-title">
					From {shortSha(data.fromCommit.sha)} to {shortSha(data.commit.sha)}
				</hx-h1>
				<hx-p class="cd-muted">
					{pluralLabel(data.commitsInRange?.length ?? 2, 'commit')} on {data.partName}
				</hx-p>
			{:else}
				<hx-h1 class="cd-title">{data.commit.message}</hx-h1>
				<hx-div class="cd-meta-row">
					<hx-code class="cd-sha">{shortSha(data.commit.sha)}</hx-code>
					<hx-span class="cd-muted">{formatCommitMeta(data.commit)}</hx-span>
				</hx-div>
				<hx-div class="cd-pill-row">
					{#if data.commit.branch === 'main'}
						<hx-span class="cd-pill-wrap" data-tone="neutral">
							<Pill variant="compact" tone="neutral">main</Pill>
						</hx-span>
					{:else}
						<hx-span class="cd-pill-wrap" data-tone="info">
							<Pill variant="compact" tone="info">{data.commit.branch}</Pill>
						</hx-span>
						{#if data.commit.prNumber && commitPrUrl}
							<hx-a
								class="cd-link"
								href={commitPrUrl}
								target="_blank"
								rel="noopener noreferrer"
								onclick={() => onOpenPr?.(data.commit.prNumber ?? 0)}
								>PR #{data.commit.prNumber}</hx-a
							>
						{:else if data.commit.prNumber && onOpenPr}
							<hx-button
								type="button"
								class="cd-link cd-link-btn"
								onclick={() => onOpenPr?.(data.commit.prNumber ?? 0)}
								>PR #{data.commit.prNumber}</hx-button
							>
						{:else if data.commit.prNumber}
							<hx-span class="cd-muted">PR #{data.commit.prNumber}</hx-span>
						{/if}
					{/if}
					{#if data.commit.isCurrent}
						<hx-span class="cd-pill-wrap" data-tone="ok">
							<Pill variant="compact" tone="ok">You are here</Pill>
						</hx-span>
					{/if}
				</hx-div>
				{#if data.commit.why}
					<hx-p class="cd-why">{data.commit.why}</hx-p>
				{/if}
			{/if}
		</hx-div>

		{#if isRange && data.commitsInRange?.length}
			<hx-section class="cd-box">
				<hx-h3 class="cd-section-title">Commits in between</hx-h3>
				<hx-div class="cd-list">
					{#each data.commitsInRange as item (item.sha)}
						<hx-button type="button" class="cd-commit-row" onclick={() => onOpenCommit?.(item.sha)}>
							<hx-code class="cd-sha">{shortSha(item.sha)}</hx-code>
							<hx-span class="cd-commit-body">
								<hx-strong class="cd-commit-msg">{item.message}</hx-strong>
								<hx-span class="cd-muted">{formatCommitMeta(item)}</hx-span>
							</hx-span>
						</hx-button>
					{/each}
				</hx-div>
			</hx-section>
		{/if}

		<hx-section class="cd-box">
			<hx-div class="cd-box-head">
				<hx-h3 class="cd-section-title">{pluralLabel(data.files.length, 'file')} changed</hx-h3>
				<hx-span class="cd-spacer"></hx-span>
				<hx-span class="cd-add">+{addedTotal}</hx-span>
				<hx-span class="cd-del">−{removedTotal}</hx-span>
			</hx-div>
			<hx-div class="cd-files">
				{#each data.files as file (file.path)}
					<hx-div class="cd-file-row">
						<hx-code class="cd-file-path">{file.path}</hx-code>
						<hx-span class="cd-add">+{file.added}</hx-span>
						<hx-span class="cd-del">−{file.removed}</hx-span>
					</hx-div>
				{/each}
			</hx-div>
		</hx-section>

		{#if diffBlocks.length}
			<hx-section class="cd-box">
				<hx-h3 class="cd-section-title">What changed in the code</hx-h3>
				{#each diffBlocks as file (file.path)}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users scroll long diff lines.) -->
					<hx-pre class="cd-diff" tabindex="0" aria-label={`Changes to ${file.path}`}
						><hx-span class="cd-diff-file">{file.path}</hx-span
						>{#each file.lines ?? [] as line, index (`${file.path}:${index}`)}<hx-span
								class={`cd-diff-line cd-line-${line.kind}`}>{line.text}</hx-span
							>{/each}</hx-pre
					>
				{/each}
				<hx-p class="cd-note">Green lines were added, red lines were removed.</hx-p>
			</hx-section>
		{/if}

		<CommitDiffPictures
			pictures={data.pictures}
			pictureStatus={data.pictureStatus}
			pictureNote={data.pictureNote}
		/>
		<CommitDiffChecks
			tests={data.tests}
			testRunnerLabel={data.testRunnerLabel}
			measures={data.measures}
			measuresNote={data.measuresNote}
			{isRange}
		/>

		{#if onBackToHistory || (data.previousSha && !isRange && onComparePrevious)}
			<hx-div class="cd-actions">
				{#if data.previousSha && !isRange && onComparePrevious}
					<hx-button
						type="button"
						class="cd-btn"
						onclick={() => onComparePrevious?.(data.previousSha ?? '', data.commit.sha)}
						>Compare with previous</hx-button
					>
				{/if}
				{#if onBackToHistory}
					<hx-button type="button" class="cd-btn" onclick={() => onBackToHistory?.()}
						>History</hx-button
					>
				{/if}
			</hx-div>
		{/if}
	{/if}
</hx-div>
