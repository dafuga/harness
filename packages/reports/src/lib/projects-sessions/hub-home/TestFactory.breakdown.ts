import { z } from 'zod';
import type { TestBreakdownData } from '../../../components/projects-sessions/hub-home/testBreakdown.types';
import type { TestStatusData } from '../../../components/projects-sessions/hub-home/testRun.types';
import { shortCommit } from '../../../helpers/strings/shortCommit';
import { toTestStatusData } from './testStatusView';

const testRowSchema = z.object({
	id: z.string().min(1),
	name: z.string().min(1),
	kind: z.enum(['unit', 'screenshot']),
	result: z.enum(['ok', 'fail', 'run']),
	durationMs: z.number().min(0).nullable().optional(),
	failure: z.string().nullable().optional(),
	description: z.string().optional(),
	matchPercent: z.number().min(0).max(100).nullable().optional(),
	referencePercent: z.number().min(0).max(100).nullable().optional(),
	tolerance: z.string().nullable().optional(),
	captures: z.array(z.object({ label: z.string(), src: z.string() })).optional()
});

/** One part's recorded run: every test and screenshot case it ran on one version. */
export const testRunRowsSchema = z.object({
	commitSha: z.string().regex(/^[a-f0-9]{7,40}$/i),
	commitMessage: z.string().nullable().optional(),
	runId: z.union([z.string(), z.number()]).nullable().optional(),
	ranOn: z.string().nullable().optional(),
	rows: z.array(testRowSchema).min(1)
});

type TestRow = z.infer<typeof testRowSchema>;

/** @pure How far the recorded version is behind the one shown, when the history says. */
function behindCountOf(commitSha: string, status: TestStatusData): number | null {
	if (commitSha.startsWith(status.currentSha)) return 0;
	const last = status.lastTestedSha;
	return last && commitSha.startsWith(last) ? (status.behindCount ?? null) : null;
}

function unitRow({ id, name, description, result, durationMs, failure }: TestRow) {
	return { id, name, description: description ?? '', result, durationMs, failure };
}

function screenshotRow({ kind: _kind, description: _description, ...row }: TestRow) {
	return row;
}

/** @pure The test breakdown of one part, or null when no run record holds its rows. */
export function toTestBreakdown(
	name: string,
	status: TestStatusData,
	record: unknown
): TestBreakdownData | null {
	const parsed = testRunRowsSchema.safeParse(record);
	if (!parsed.success) return null;
	const { commitSha, commitMessage, runId, ranOn, rows } = parsed.data;
	return {
		name,
		status: status.status,
		commitSha,
		commitMessage: commitMessage ?? null,
		behindCount: behindCountOf(commitSha, status),
		ranOn: ranOn ?? null,
		runDetail: runId === null || runId === undefined ? null : `Run ${runId}`,
		cases: rows.filter((row) => row.kind === 'screenshot').map(screenshotRow),
		units: rows.filter((row) => row.kind === 'unit').map(unitRow)
	};
}

/**
 * @pure The test card and breakdown of one part from its run record, against the version shown.
 * Null when there is no record or no version to compare it with.
 */
export function toPartTests(
	name: string,
	record: unknown,
	currentSha: string | null,
	visual: boolean
): { test: TestStatusData; testBreakdown: TestBreakdownData } | null {
	const parsed = testRunRowsSchema.safeParse(record);
	if (!parsed.success || !currentSha) return null;
	const { commitSha, runId, rows } = parsed.data;
	const current = commitSha.startsWith(currentSha) || currentSha.startsWith(commitSha);
	const failing = rows.filter((row) => row.result === 'fail');
	const test = toTestStatusData({
		visual,
		currentSha: shortCommit(currentSha),
		running: current && rows.some((row) => row.result === 'run'),
		run: current
			? {
					id: runId ?? null,
					passed: rows.filter((row) => row.result === 'ok').length,
					total: rows.length,
					failingNames: failing.map((row) => row.name)
				}
			: null,
		lastTestedSha: current ? null : shortCommit(commitSha)
	});
	const testBreakdown = toTestBreakdown(name, test, record);
	return testBreakdown ? { test, testBreakdown } : null;
}
