<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import DataTable from '$reports/components/shared-primitives/DataTable.svelte';
	import type {
		ModelScorecard,
		ModelScorecardRow
	} from '../../../../../src/utils/agents-providers/modelScorecard.types';
	import '../../lib/styles/hub-scorecard.css';

	let { scorecard }: { scorecard: ModelScorecard } = $props();

	function fmtPct(v: number | null) {
		return v === null ? '—' : `${v}%`;
	}

	function fmtDuration(ms: number | null) {
		if (ms === null) return '—';
		const mins = Math.round(ms / 60_000);
		if (mins < 60) return `${mins}m`;
		const h = Math.floor(mins / 60);
		const m = mins % 60;
		return m ? `${h}h${m}m` : `${h}h`;
	}

	function fmtCost(row: ModelScorecardRow) {
		const parts: string[] = [];
		if (row.medianTokensPerDoneTask !== null) {
			parts.push(
				row.medianTokensPerDoneTask >= 1_000_000
					? `${(row.medianTokensPerDoneTask / 1_000_000).toFixed(2)}M tok`
					: `${Math.round(row.medianTokensPerDoneTask / 1_000)}k tok`
			);
		}
		if (row.estWeeklyPctPerDoneTask !== null) {
			parts.push(`~${row.estWeeklyPctPerDoneTask.toFixed(2)}% wk`);
		}
		return parts.length ? parts.join(' / ') : '—';
	}
</script>

<hx-section class="hh-scorecard" aria-labelledby="hh-scorecard-title">
	<hx-div class="hh-scorecard-head">
		<hx-h2 class="hh-section-title" id="hh-scorecard-title">Model scorecard</hx-h2>
		{#if scorecard.mock}
			<hx-span class="hh-scorecard-badge" data-testid="scorecard-mock-badge">MOCK</hx-span>
		{/if}
	</hx-div>
	<DataTable
		label="Model scorecard"
		tableClass="hh-scorecard-table"
		isEmpty={!scorecard.rows.length}
	>
		{#snippet header()}
			<hx-tr>
				<hx-th scope="col">Arm / model</hx-th>
				<hx-th scope="col">Runs</hx-th>
				<hx-th scope="col">Done</hx-th>
				<hx-th scope="col">First-try</hx-th>
				<hx-th scope="col">Median time</hx-th>
				<hx-th scope="col">Cost / done</hx-th>
				<hx-th scope="col">Confidence</hx-th>
			</hx-tr>
		{/snippet}
		{#each scorecard.rows as row (`${row.arm}:${row.taskKind}`)}
			<hx-tr>
				<hx-td>{row.label}</hx-td>
				<hx-td>{row.runs}</hx-td>
				<hx-td>{fmtPct(row.donePct)}</hx-td>
				<hx-td>{fmtPct(row.firstTryPct)}</hx-td>
				<hx-td>
					{fmtDuration(row.medianTimeToDoneMs)}
					{#if row.medianActiveMs !== null}
						({fmtDuration(row.medianActiveMs)} act / {fmtDuration(row.medianWaitingMs)} wait)
					{/if}
				</hx-td>
				<hx-td>{fmtCost(row)}</hx-td>
				<hx-td>{row.confidence}</hx-td>
			</hx-tr>
		{/each}
	</DataTable>
	{#if scorecard.limitations.length}
		<hx-div class="hh-scorecard-notes">
			{#each scorecard.limitations as note (note)}
				<hx-p>{note}</hx-p>
			{/each}
		</hx-div>
	{/if}
</hx-section>
