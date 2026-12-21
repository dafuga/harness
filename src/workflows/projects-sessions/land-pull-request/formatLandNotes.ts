import { shortCommit } from '$reports/helpers/strings/shortCommit';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type {
	LandFailureDetails,
	LandResult,
	UnitFailureRow,
	UnitRunReceipt
} from './landPullRequest.types';

export class LandFailedError extends ExpectedCliError {
	readonly details: LandFailureDetails;

	constructor(message: string, details: LandFailureDetails) {
		super(message);
		this.details = details;
	}
}

export function formatDuration(ms: number): string {
	if (ms < 1000) return `${Math.round(ms)}ms`;
	return `${(ms / 1000).toFixed(1)}s`;
}

export function formatLandSteps(result: Omit<LandResult, 'note'>): string {
	if (!result.steps) return '';
	const s = result.steps;
	const parts = [
		`pr-read ${formatDuration(s.prReadMs)}`,
		`fetch ${formatDuration(s.fetchMs)}`,
		`worktree ${formatDuration(s.worktreeMs)}`,
		`units ${formatDuration(s.unitsMs)} (${result.testsRun} run, ${result.testsCached} cached)`,
		`push ${formatDuration(s.pushMs)}`,
		`merge ${formatDuration(s.mergeMs)}`
	];
	return ` Steps: ${parts.join(' · ')}.`;
}

export function formatSuccessNote(result: Omit<LandResult, 'note'>): string {
	const elapsed = formatDuration(result.elapsedMs);
	const mergeShort = shortCommit(result.mergeSha);
	const headShort = shortCommit(result.headSha);
	const stepText = formatLandSteps(result);
	if (result.skippedTests) {
		return `Landed ${result.repo}#${result.pr} (merge ${mergeShort}): tests skipped by ${result.skippedBy ?? 'unknown'} in ${elapsed} [head ${headShort}].${stepText}`;
	}
	const scope =
		result.testsTotal === 0
			? '0 affected units'
			: `${result.testsRun}/${result.testsTotal} units run, ${result.testsCached} cached`;
	const toleranceNote = result.acceptedTolerances
		? `; tolerances accepted by ${result.acceptedBy ?? 'unknown'} (${result.toleratedUnits.length} visual)`
		: '';
	const knownNote = result.knownFailures
		? `; ${result.knownFailures} already failing on ${result.baseBranch}, none worse`
		: '';
	return `Landed ${result.repo}#${result.pr} (merge ${mergeShort}): passed (${scope}${knownNote}${toleranceNote}) in ${elapsed} [base ${shortCommit(result.baseSha)}..head ${headShort}].${stepText}`;
}

export function formatFailureNote(input: {
	repo: string;
	pr: number;
	headSha: string;
	diffBase: string;
	receipt: UnitRunReceipt;
	failing: UnitFailureRow[];
	diff: string;
}): string {
	const { failing } = input;
	const elapsed = formatDuration(input.receipt.elapsedMs);
	const unitsText = failing.length
		? failing.slice(0, 12).map(formatFailingRow).join('; ')
		: 'unit verification did not complete cleanly';
	const overflow = failing.length > 12 ? ` (+${failing.length - 12} more)` : '';
	const header = `Land failed for ${input.repo}#${input.pr} (not merged): ${failing.length}/${input.receipt.total} units failed in ${elapsed}.`;
	const lines = [header, `Failing units: ${unitsText}${overflow}`];
	if (input.diff.trim()) {
		lines.push(
			`Diff (${shortCommit(input.diffBase)}..${shortCommit(input.headSha)}):\n${input.diff.trim()}`
		);
	}
	return lines.join('\n');
}

function formatFailingRow(row: UnitFailureRow): string {
	const parts = [row.id];
	if (typeof row.match === 'number') parts.push(`match=${row.match.toFixed(2)}%`);
	if (row.host) parts.push(`host=${row.host}`);
	const reason = (row.error ?? 'failed').replace(/\s+/g, ' ').trim().slice(0, 180);
	return `${parts.join(' ')}: ${reason}`;
}
