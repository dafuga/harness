import type { TestStatusKind } from './testRun.types';

export type TestCaseResult = 'ok' | 'fail' | 'run';

export interface UnitTestRowData {
	readonly id: string;
	readonly name: string;
	/** What the test checks, in plain words. */
	readonly description: string;
	readonly result: TestCaseResult;
	readonly durationMs?: number | null;
	readonly failure?: string | null;
}

export interface ScreenshotCapture {
	readonly label: string;
	readonly src: string;
}

export interface ScreenshotCaseData {
	readonly id: string;
	readonly name: string;
	readonly result: TestCaseResult;
	readonly durationMs?: number | null;
	/** Percent match with the prototype crop. */
	readonly matchPercent?: number | null;
	/** Percent match with the last approved capture. */
	readonly referencePercent?: number | null;
	readonly tolerance?: string | null;
	readonly failure?: string | null;
	readonly captures?: readonly ScreenshotCapture[];
}

export interface TestBreakdownData {
	readonly name: string;
	readonly status: TestStatusKind;
	readonly commitSha: string;
	readonly commitMessage?: string | null;
	/** Commits between the tested version and the one on screen. */
	readonly behindCount?: number | null;
	readonly ranOn?: string | null;
	/** Run number and time, shown quieter after the machine. */
	readonly runDetail?: string | null;
	readonly cases: readonly ScreenshotCaseData[];
	readonly units: readonly UnitTestRowData[];
}
