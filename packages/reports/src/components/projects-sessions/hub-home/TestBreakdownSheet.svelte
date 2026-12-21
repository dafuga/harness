<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import DetailPanel from './DetailPanel.svelte';
	import ScreenshotCaseRow from './ScreenshotCaseRow.svelte';
	import TestStatusIcon from './TestStatusIcon.svelte';
	import UnitTestRow from './UnitTestRow.svelte';
	import type { TestBreakdownData } from './testBreakdown.types';
	import { countBreakdown } from './testBreakdownFormat';
	import { formatTestStatus } from './testRunFormat';
	import { pluralLabel, shortSha } from './commitBuildFormat';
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
		{ key: 'wall', label: 'Total test time' },
		{ key: 'commit', label: 'Commit tested' },
		{ key: 'machine', label: 'Ran on' }
	];
</script>

<DetailPanel title={`Tests: ${data.name}`} kind="part" {onBack} {onClose}>
	<hx-div class="tbs" data-part="TestBreakdownSheet" data-harness-component="test-breakdown-sheet">
		<hx-section class="tbs-box" aria-label="Totals">
			<hx-div class="tbs-head">
				<hx-h3>Totals</hx-h3>
				<hx-span class="tbs-spacer"></hx-span>
				<Pill variant="compact" tone={status.tone} state={data.status}
					><TestStatusIcon word={status.word} spinning={data.status === 'testing'} />{status.label}</Pill
				>
			</hx-div>
			<DetailList {rows} rowKey={(row) => row.key}>
				{#snippet label(row)}{row.label}{/snippet}
				{#snippet children(row)}
					{#if row.key === 'run'}
						{counts.total - counts.running} of {counts.total}{counts.running
							? ` · ${counts.running} running`
							: ''}
					{:else if row.key === 'passed'}
						{counts.passed}{counts.failed ? ` · ${counts.failed} failed` : ''}
					{:else if row.key === 'wall'}
						{counts.seconds} s
					{:else if row.key === 'commit'}
						<hx-code>{shortSha(data.commitSha)}</hx-code>
						{data.commitMessage}{data.behindCount
							? ` · ${pluralLabel(data.behindCount, 'commit')} behind what you are looking at`
							: ''}
					{:else}
						{data.ranOn ?? 'Not recorded'}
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
					<hx-span class="tbs-muted">From the contract</hx-span>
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
