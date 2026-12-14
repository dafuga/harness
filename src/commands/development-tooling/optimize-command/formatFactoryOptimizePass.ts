// @harness-uid u_mjvpf3f22k
import type { FactoryOptimizePassReport, FactoryTrialResult } from './factoryOptimizePass.types';

const MOCK_NOTE = 'MOCK: trial cost and time come from fixture figures, not measured runs.';

function trialLine(trial: FactoryTrialResult): string {
	const result = trial.passed ? 'passed' : `failed rows ${trial.failedRows.join(', ')}`;
	const time = (trial.durationMs / 1000).toFixed(1);
	return `Trial ${trial.trial}: ${result}, $${trial.costUsd.toFixed(4)}, ${time}s`;
}

function verdictLine(report: FactoryOptimizePassReport): string {
	const { pick, verdict } = report;
	if (!pick || !verdict) return '';
	const rung = `${pick.to.model} ${pick.to.effort}`;
	return verdict.keep
		? `Kept ${rung} for ${pick.stepId}: ${verdict.reason}`
		: `Reverted ${rung} for ${pick.stepId}: ${verdict.reason}`;
}

/** The printed result of one optimizer pass: mock note, trials, verdict, records and PR. */
export function formatFactoryOptimizePass(report: FactoryOptimizePassReport): string {
	if (!report.pick) return report.message;
	const lines = [
		MOCK_NOTE,
		report.message,
		...report.trials.map(trialLine),
		`Paid calls: ${report.paidCalls}`,
		verdictLine(report),
		`Ledger: ${report.entry?.decision} line appended; lesson: ${report.lesson}`
	];
	if (report.pr) {
		lines.push(`Would open PR (mock, none opened): ${report.pr.branch} "${report.pr.title}"`);
		lines.push(`  changes ${report.pr.files.join(', ')}`);
	}
	return lines.join('\n');
}
