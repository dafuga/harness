<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import type { HistoryListProps } from './commitBuild.types';
	import { formatCommitMeta, pluralLabel, shortSha } from './commitBuildFormat';
	import './HistoryList.css';

	let {
		commits,
		title,
		currentSha = null,
		comparing = false,
		selectedShas = [],
		emptyText = 'No commits recorded yet.',
		detachedNotice = null,
		nearestMainSha = null,
		onStartCompare,
		onCancelCompare,
		onSelectCommit,
		onOpenCommit,
		onOpenNearestMain
	}: HistoryListProps = $props();

	const heading = $derived(title?.trim() || pluralLabel(commits.length, 'commit'));
	const comparePrompt = $derived(
		selectedShas.length > 0 ? 'Now tap the second commit' : 'Tap the first commit to compare'
	);
	const canCompare = $derived(commits.length >= 2 && Boolean(onStartCompare || onSelectCommit));

	function isSelected(sha: string): boolean {
		return selectedShas.includes(sha);
	}

	function handleRowClick(sha: string): void {
		if (comparing) {
			onSelectCommit?.(sha);
			return;
		}
		onOpenCommit?.(sha);
	}
</script>

<hx-section
	class="hl-box"
	data-part="HistoryList"
	data-harness-component="history-list"
	aria-label={heading}
>
	<hx-div class="hl-head">
		<hx-h3 class="hl-title">{heading}</hx-h3>
		<hx-span class="hl-spacer"></hx-span>
		{#if comparing}
			<hx-button type="button" class="hl-btn" onclick={() => onCancelCompare?.()}>Cancel</hx-button>
		{:else if canCompare}
			<hx-button type="button" class="hl-btn" onclick={() => onStartCompare?.()}>
				<hx-svg
					viewBox="0 0 24 24"
					width="15"
					height="15"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					aria-hidden="true"
				>
					<hx-svg-rect x="3" y="4" width="7" height="16" rx="1.5" />
					<hx-svg-rect x="14" y="4" width="7" height="16" rx="1.5" />
				</hx-svg>
				Compare two
			</hx-button>
		{/if}
	</hx-div>

	{#if detachedNotice}
		<hx-div class="hl-notice" role="status">
			<hx-span>{detachedNotice}</hx-span>
			{#if nearestMainSha && onOpenNearestMain}
				<hx-button
					type="button"
					class="hl-link-btn"
					onclick={() => onOpenNearestMain?.(nearestMainSha)}
				>
					See nearest on main ({shortSha(nearestMainSha)})
				</hx-button>
			{/if}
		</hx-div>
	{/if}

	{#if comparing}
		<hx-p class="hl-prompt" role="status">{comparePrompt}</hx-p>
	{/if}

	{#if commits.length === 0}
		<EmptyMessage text={emptyText} />
	{:else}
		<hx-div class="hl-list" role="list">
			{#each commits as commit (commit.sha)}
				{@const selected = comparing && isSelected(commit.sha)}
				{@const here = commit.isCurrent || (currentSha != null && commit.sha === currentSha)}
				{@const failedCount = commit.failedTestsCount ?? 0}
				<hx-div class="hl-item" role="listitem">
					<hx-button
						type="button"
						class="hl-row"
						class:hl-row-selected={selected}
						aria-pressed={comparing ? selected : undefined}
						data-sha={commit.sha}
						data-selected={selected ? 'true' : undefined}
						onclick={() => handleRowClick(commit.sha)}
					>
						<hx-code class="hl-sha">{shortSha(commit.sha)}</hx-code>
						<hx-span class="hl-body">
							<hx-strong class="hl-msg">{commit.message}</hx-strong>
							<hx-span class="hl-meta">{formatCommitMeta(commit)}</hx-span>
							<hx-span class="hl-pills">
								{#if commit.branch === 'main'}
									<hx-span class="hl-pill-wrap" data-tone="neutral">
										<Pill variant="compact" tone="neutral">main</Pill>
									</hx-span>
								{:else}
									<hx-span class="hl-pill-wrap" data-tone="info">
										<Pill variant="compact" tone="info">{commit.branch}</Pill>
									</hx-span>
									{#if commit.prNumber}
										<hx-span class="hl-pill-wrap" data-tone="neutral">
											<Pill variant="compact" tone="neutral">PR #{commit.prNumber}</Pill>
										</hx-span>
									{/if}
								{/if}
								{#if here}
									<hx-span class="hl-pill-wrap" data-tone="ok">
										<Pill variant="compact" tone="ok">You are here</Pill>
									</hx-span>
								{:else if commit.isNewerOnMain}
									<hx-span class="hl-pill-wrap" data-tone="warn">
										<Pill variant="compact" tone="warn">Newer on main</Pill>
									</hx-span>
								{/if}
								{#if failedCount > 0}
									<hx-span class="hl-pill-wrap" data-tone="warn">
										<Pill variant="compact" tone="warn"
											>{pluralLabel(failedCount, 'test')} failed</Pill
										>
									</hx-span>
								{/if}
							</hx-span>
						</hx-span>
						{#if !comparing}
							<hx-svg
								class="hl-chevron"
								viewBox="0 0 24 24"
								width="16"
								height="16"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								aria-hidden="true"
							>
								<hx-svg-path d="M9 6l6 6-6 6" />
							</hx-svg>
						{/if}
					</hx-button>
				</hx-div>
			{/each}
		</hx-div>
	{/if}
</hx-section>
