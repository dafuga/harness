<script lang="ts">
	import BuildBadge from '../../../../src/components/projects-sessions/hub-home/BuildBadge.svelte';
	import BuildProgress from '../../../../src/components/projects-sessions/hub-home/BuildProgress.svelte';
	import CommitBadge from '../../../../src/components/projects-sessions/hub-home/CommitBadge.svelte';
	import CommitDiffView from '../../../../src/components/projects-sessions/hub-home/CommitDiffView.svelte';
	import HistoryList from '../../../../src/components/projects-sessions/hub-home/HistoryList.svelte';
	import '../../../../src/lib/styles/app-tokens.css';
	import {
		catalogBuildBadges,
		catalogBuildProgressCard,
		catalogBuildProgressInline,
		catalogCommitStates,
		catalogCommits,
		catalogDiffRange,
		catalogDiffSingle
	} from './commitBuildFixtures';

	const noop = () => {};
</script>

<main class="cb-catalog" data-harness-component="app-shell">
	<section class="cb-sec" id="sec-build-progress">
		<h2>BuildProgress</h2>
		<BuildProgress data={catalogBuildProgressCard} variant="card" />
		<BuildProgress data={catalogBuildProgressInline} variant="inline" />
	</section>

	<section class="cb-sec" id="sec-commit-badge">
		<h2>CommitBadge</h2>
		{#each catalogCommitStates as item (item.label)}
			<div class="cb-case">
				<span class="cb-label">{item.label}</span>
				<CommitBadge
					commit={item.commit}
					stateInfo={item.stateInfo}
					variant={item.variant ?? 'full'}
					onOpenHistory={item.variant ? undefined : noop}
					onOpenPr={item.variant ? undefined : noop}
				/>
			</div>
		{/each}
	</section>

	<section class="cb-sec" id="sec-history-list">
		<h2>HistoryList</h2>
		<HistoryList commits={catalogCommits} onStartCompare={noop} onOpenCommit={noop} />
		<HistoryList
			commits={catalogCommits}
			comparing={true}
			selectedShas={[catalogCommits[0].sha]}
			onCancelCompare={noop}
			onSelectCommit={noop}
		/>
		<HistoryList commits={[]} />
	</section>

	<section class="cb-sec" id="sec-build-badge">
		<h2>BuildBadge</h2>
		<div class="cb-pill-strip">
			{#each catalogBuildBadges as item (item.partId)}
				<BuildBadge data={item} variant="pill" />
			{/each}
		</div>
		{#each catalogBuildBadges as item (item.partId)}
			<BuildBadge
				data={item}
				variant="card"
				onOpenCompare={noop}
				onOpenPart={noop}
				onOpenPr={noop}
			/>
		{/each}
	</section>

	<section class="cb-sec" id="sec-commit-diff">
		<h2>CommitDiffView</h2>
		<CommitDiffView
			data={catalogDiffSingle}
			onComparePrevious={noop}
			onBackToHistory={noop}
			onOpenPr={noop}
		/>
		<CommitDiffView data={catalogDiffRange} onOpenCommit={noop} onBackToHistory={noop} />
		<CommitDiffView
			data={{
				mode: 'single',
				partName: 'Task card',
				commit: catalogCommits[0],
				files: [],
				detached: true,
				nearestMainSha: catalogCommits[1].sha
			}}
			onOpenNearestMain={noop}
		/>
	</section>
</main>

<style>
	:global(body) {
		margin: 0;
		background: #191919;
		color: #f5f4f1;
		font-family: Inter, ui-sans-serif, system-ui, sans-serif;
	}
	.cb-catalog {
		--hx-color-surface: #191919;
		--hx-color-background: #191919;
		--hx-color-surface-raised: #212121;
		--hx-color-border: #31312e;
		--hx-color-border-strong: #45443f;
		--hx-color-text: #f5f4f1;
		--hx-color-text-supporting: #cfcdc7;
		--hx-color-text-muted: #a3a19a;
		--hx-color-selected: #30302e;
		max-width: 720px;
		margin: 0 auto;
		padding: 16px;
		display: grid;
		gap: 24px;
		box-sizing: border-box;
	}
	.cb-sec {
		display: grid;
		gap: 12px;
		min-width: 0;
	}
	.cb-sec h2 {
		margin: 0;
		font-size: 14px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--hx-color-text-muted);
	}
	.cb-case {
		display: grid;
		gap: 4px;
		min-width: 0;
	}
	.cb-label {
		font-size: 12px;
		color: var(--hx-color-text-muted);
	}
	.cb-pill-strip {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
