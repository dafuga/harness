<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import type { TestBreakdownData } from './testBreakdown.types';

	/** @pure Totals over every screenshot case and unit test of a breakdown. */
	function countBreakdown(data: TestBreakdownData): {
		readonly total: number;
		readonly running: number;
		readonly passed: number;
		readonly failed: number;
		readonly seconds: number;
	} {
		const all = [...data.cases, ...data.units];
		const running = all.filter((row) => row.result === 'run').length;
		const failed = all.filter((row) => row.result === 'fail').length;
		const ms = all.reduce((sum, row) => sum + (row.durationMs ?? 0), 0);
		return {
			total: all.length,
			running,
			passed: all.length - running - failed,
			failed,
			seconds: Math.round(ms / 100) / 10
		};
	}
</script>

<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import DetailPanel from './DetailPanel.svelte';
	import ScreenshotCaseRow from './ScreenshotCaseRow.svelte';
	import TestStatusIcon from './TestStatusIcon.svelte';
	import UnitTestRow from './UnitTestRow.svelte';
	import { formatTestStatus } from './testRunFormat';
	import { pluralLabel, shortSha } from './commitBuildFormat';
	import './TestStatusBadge.css';
	import './TestBreakdownSheet.css';

	let {
		data,
		onClose,
		onBack,
		onCompare,
		onHistory
	}: {
		/** Every screenshot case and unit test of one part on one version. */
		data: TestBreakdownData;
		/** Called when the sheet is closed. */
		onClose: () => void;
		/** Shows a Back button when the sheet opened from another panel. */
		onBack?: () => void;
		/** Shows Compare on screenshot cases; called with the case id. */
		onCompare?: (id: string) => void;
		/** Shows History; called with a case or unit test id. */
		onHistory?: (id: string) => void;
	} = $props();

	let openCase = $state<string | null>(null);
	const counts = $derived(countBreakdown(data));
	const status = $derived(formatTestStatus(data.status));
	const rows = [
		{ key: 'run', label: 'Tests run' },
		{ key: 'passed', label: 'Passed' },
		{ key: 'wall', label: 'Wall time' },
		{ key: 'commit', label: 'Commit tested' },
		{ key: 'machine', label: 'Ran on' }
	];
</script>

<DetailPanel className="tbs-panel" title={`Tests: ${data.name}`} kind="part" {onBack} {onClose}>
	<hx-div class="tbs" data-part="TestBreakdownSheet" data-harness-component="test-breakdown-sheet">
		<hx-section class="tbs-box" aria-label="Totals">
			<hx-div class="tbs-head">
				<hx-h3>Totals</hx-h3>
				<hx-span class="tbs-spacer"></hx-span>
				<hx-span class="tst-pill-wrap" data-tone={status.tone}>
					<Pill variant="compact" tone={status.tone} state={data.status}
						><TestStatusIcon
							word={status.word}
							spinning={data.status === 'testing'}
						/>{status.label}</Pill
					>
				</hx-span>
			</hx-div>
			<DetailList {rows} rowKey={(row) => row.key} grouped={false} className="tbs-list">
				{#snippet label(row)}{row.label}{/snippet}
				{#snippet children(row)}
					{#if row.key === 'run'}
						{counts.total - counts.running} of {counts.total}{counts.running
							? ` · ${counts.running} running`
							: ''}
					{:else if row.key === 'passed'}
						<hx-span class="tbs-ok">{counts.passed}</hx-span>{#if counts.failed}{' · '}<hx-span
								class="tbs-err">{counts.failed} failed</hx-span
							>{/if}
					{:else if row.key === 'wall'}
						{counts.seconds} s
					{:else if row.key === 'commit'}
						<hx-code>{shortSha(data.commitSha)}</hx-code>
						<hx-span class="tbs-quiet"
							>{data.commitMessage}{data.behindCount
								? ` · ${pluralLabel(data.behindCount, 'commit')} behind what you are looking at`
								: ''}</hx-span
						>
					{:else}
						{data.ranOn ?? 'Not recorded'}
						{#if data.runDetail}<hx-span class="tbs-quiet">{data.runDetail}</hx-span>{/if}
					{/if}
				{/snippet}
			</DetailList>
		</hx-section>
		{#if data.cases.length}
			<hx-section class="tbs-box" aria-label="Screenshot tests">
				<hx-div class="tbs-head">
					<hx-h3>Screenshot tests</hx-h3>
					<hx-span class="tbs-muted">{pluralLabel(data.cases.length, 'case')}</hx-span>
				</hx-div>
				<hx-div>
					{#each data.cases as row (row.id)}
						<ScreenshotCaseRow
							{row}
							open={openCase === row.id}
							onToggle={(id) => (openCase = openCase === id ? null : id)}
							{onCompare}
							{onHistory}
						/>
					{/each}
				</hx-div>
			</hx-section>
		{/if}
		{#if data.units.length}
			<hx-section class="tbs-box" aria-label="Unit tests">
				<hx-div class="tbs-head">
					<hx-h3>Unit tests</hx-h3>
					<hx-span class="tbs-muted"
						>From the contract: results, failures, success and denied</hx-span
					>
				</hx-div>
				<hx-div>
					{#each data.units as test (test.id)}
						<UnitTestRow {test} {onHistory} />
					{/each}
				</hx-div>
			</hx-section>
		{/if}
	</hx-div>
</DetailPanel>
