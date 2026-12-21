import { clampPercent, pluralLabel } from './commitBuildFormat';
import type { TestRunRowStatus, TestStatusData, TestStatusKind } from './testRun.types';

export type TestPillTone = 'ok' | 'warn' | 'info' | 'neutral' | 'error';

type TestWord = 'ok' | 'fail' | 'stale' | 'run';

const WORD_BY_KIND: Record<TestStatusKind, TestWord> = {
	tested: 'ok',
	failing: 'fail',
	'not-tested': 'stale',
	testing: 'run'
};

const WORD_LABEL: Record<TestWord, string> = {
	ok: 'Tested on this version',
	fail: 'Tested, failing',
	stale: 'Not tested on this version',
	run: 'Testing now'
};

const WORD_TONE: Record<TestWord, TestPillTone> = {
	ok: 'ok',
	fail: 'error',
	stale: 'warn',
	run: 'info'
};

/** @pure Map a test status kind to its prototype word and tone. */
export function formatTestStatus(status: TestStatusKind): {
	readonly label: string;
	readonly tone: TestPillTone;
	readonly word: TestWord;
} {
	const word = WORD_BY_KIND[status];
	return { label: WORD_LABEL[word], tone: WORD_TONE[word], word };
}

/** @pure Short pill text for one test status, with the failing count when failing. */
export function formatTestPillText(data: TestStatusData): string {
	switch (data.status) {
		case 'tested':
			return 'Tested';
		case 'failing':
			return `${pluralLabel(data.total != null && data.passed != null ? data.total - data.passed : 1, 'test')} failing`;
		case 'testing':
			return 'Testing';
		case 'not-tested':
			return 'Not tested';
	}
}

function failedCountOf(data: TestStatusData): number {
	if (data.total != null && data.passed != null) return Math.max(0, data.total - data.passed);
	return data.failingNames?.length ?? 1;
}

function staleLine(data: TestStatusData): string {
	if (!data.lastTestedSha) return 'No test run on this version';
	if (data.behindCount != null && data.behindCount > 0) {
		return `Last tested on ${data.lastTestedSha}, ${pluralLabel(data.behindCount, 'commit')} behind`;
	}
	return `Last tested on ${data.lastTestedSha}`;
}

const LINE_BY_STATUS: Record<TestStatusKind, (data: TestStatusData) => string> = {
	tested: (d) => (d.runAt ? `Passed · ${d.runAt}` : 'Passed'),
	failing: (d) => {
		const head = `${pluralLabel(failedCountOf(d), 'test')} failing`;
		return d.runAt ? `${head} · ${d.runAt}` : head;
	},
	testing: (d) => (d.runId != null && d.runAt ? `Run #${d.runId} · ${d.runAt}` : 'Testing now'),
	'not-tested': staleLine
};

/** @pure Status line shown beside the pill, such as Passed or commits behind. */
export function formatTestLine(data: TestStatusData): string {
	return LINE_BY_STATUS[data.status](data);
}

/** @pure What was tested line: screenshot match for visual parts, unit counts otherwise. */
export function formatTestWhat(data: TestStatusData): string {
	if (data.visual) {
		if (data.status === 'testing' || data.matchPercent == null) return 'Screenshot vs prototype';
		return `Screenshot vs prototype ${clampPercent(data.matchPercent)}% match`;
	}
	if (data.status === 'testing') return 'Unit tests running';
	if (data.passed != null && data.total != null) {
		return `${data.passed} of ${data.total} unit tests passed`;
	}
	return 'Unit tests';
}

/** @pure Tone word for a screenshot match percent: good, middling, or failing. */
export function formatMatchTone(percent: number | null | undefined): 'ok' | 'warn' | 'error' {
	if (percent == null || !Number.isFinite(percent)) return 'warn';
	if (percent >= 90) return 'ok';
	if (percent < 80) return 'error';
	return 'warn';
}

/** @pure Pill label for one test run row status. */
export function formatTestRunPill(status: TestRunRowStatus): string {
	switch (status) {
		case 'tested':
			return 'Tested';
		case 'failing':
			return 'Tested, failing';
		case 'testing':
			return 'Testing now';
		case 'none':
			return 'Not tested';
	}
}

/** @pure Tone for a test run row status pill. */
export function formatTestRunTone(status: TestRunRowStatus): TestPillTone {
	switch (status) {
		case 'tested':
			return 'ok';
		case 'failing':
			return 'error';
		case 'testing':
			return 'info';
		case 'none':
			return 'neutral';
	}
}

const SAFE_TEST_SHA_RE = /^[a-f0-9]{7,40}$/i;

/** @pure Return a trimmed SHA, or throw when it is not a plausible commit SHA. */
export function requireTestSha(sha: string | null | undefined, label: string): string {
	const value = (sha ?? '').trim();
	if (!SAFE_TEST_SHA_RE.test(value)) throw new Error(`Invalid ${label} SHA`);
	return value;
}

/** @pure Return a nonnegative integer count, or throw when it is not one. */
export function requireTestCount(value: number, label: string): number {
	if (!Number.isInteger(value) || value < 0) throw new Error(`Invalid ${label} count`);
	return value;
}

/** @pure Throw when passed tests exceed the total or either count is malformed. */
export function requireTestRunCounts(passed: number, total: number): void {
	requireTestCount(passed, 'passed tests');
	requireTestCount(total, 'total tests');
	if (passed > total) throw new Error('Passed tests cannot exceed total tests');
}

/** @pure Clamp a screenshot match percent, or throw when it is not finite. */
export function testMatchOrNull(value: number | null | undefined): number | null {
	if (value == null) return null;
	if (!Number.isFinite(value)) throw new Error('Invalid screenshot match percent');
	return clampPercent(value);
}
