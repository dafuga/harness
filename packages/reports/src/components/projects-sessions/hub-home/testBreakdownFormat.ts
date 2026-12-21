import type { ScreenshotCaseData, TestBreakdownData, TestCaseResult } from './testBreakdown.types';

/** @pure Milliseconds below one second, otherwise seconds with one decimal. */
export function formatDuration(ms: number): string {
	return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** @pure Result label, tone and status icon word for one test. */
export function formatCaseResult(result: TestCaseResult): {
	readonly label: string;
	readonly tone: 'ok' | 'error' | 'info';
	readonly word: 'ok' | 'fail' | 'run';
} {
	if (result === 'ok') return { label: 'Passed', tone: 'ok', word: 'ok' };
	if (result === 'fail') return { label: 'Failed', tone: 'error', word: 'fail' };
	return { label: 'Running', tone: 'info', word: 'run' };
}

/** @pure One line under a screenshot case: time, both matches and tolerance. */
export function formatCaseSummary(row: ScreenshotCaseData): string {
	if (row.result === 'run') return 'Taking the picture';
	const parts: string[] = [];
	if (row.durationMs != null) parts.push(formatDuration(row.durationMs));
	if (row.matchPercent != null) parts.push(`${row.matchPercent}% like the prototype`);
	if (row.referencePercent != null) parts.push(`${row.referencePercent}% like the build reference`);
	if (row.tolerance) parts.push(`tolerance ${row.tolerance}`);
	return parts.join(' · ');
}

/** @pure Totals over every screenshot case and unit test of a breakdown. */
export function countBreakdown(data: TestBreakdownData): {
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
