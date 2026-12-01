// @harness-uid u_h2cj5iwl23
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { stepWorkspace } from './stepCheck';

type Assertion = { status: string; fullName: string; title: string; failureMessages?: string[] };
type Report = { testResults?: { message?: string; assertionResults?: Assertion[] }[] };

export interface TestRun {
	tests: { name: string; ok: boolean; message: string }[];
	/** False when a file did not load or the runner failed, whatever the single tests say. */
	clean: boolean;
	output: string;
}

export interface HiddenTests {
	files: string[];
	passed: number;
	total: number;
	ok: boolean;
	failed: string[];
	/** Kept in the result file for people; never sent to the model. */
	tail?: string;
}

/** One real Vitest run of whole test files, read back test by test. */
export function runTestFiles(cwd: string, files: string[]): TestRun {
	const workspace = resolve(cwd, stepWorkspace(files[0]));
	const directory = mkdtempSync(join(tmpdir(), 'harness-test-files-'));
	const report = join(directory, 'report.json');
	try {
		const child = spawnSync(
			'node',
			[
				join(cwd, 'node_modules/vitest/vitest.mjs'),
				'run',
				...files.map((file) => relative(workspace, resolve(cwd, file))),
				'--maxWorkers',
				'1',
				'--reporter=json',
				'--reporter=default',
				'--outputFile',
				report
			],
			{ cwd: workspace, timeout: 240_000, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }
		);
		const suites = readReport(report).testResults ?? [];
		const tests = suites.flatMap((suite) => suite.assertionResults ?? []);
		const loaded = suites.length > 0 && suites.every((suite) => suite.assertionResults?.length);
		const output = (child.stdout ?? '') + '\n' + (child.stderr ?? '');
		return {
			tests: tests.map((test) => ({
				name: test.title,
				ok: test.status === 'passed',
				message: (test.failureMessages ?? []).join('\n')
			})),
			clean: loaded && (child.status === 0 || tests.some((test) => test.status !== 'passed')),
			output
		};
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
}

/**
 * The independent check: the module's existing tests, which the model never saw, run against the
 * code the model wrote. Their result is reported and never fed back.
 */
export function hiddenTests(cwd: string, files: string[]): HiddenTests | undefined {
	if (!files.length) return undefined;
	const run = runTestFiles(cwd, files);
	const failed = run.tests.filter((test) => !test.ok).map((test) => test.name);
	const ok = run.clean && run.tests.length > 0 && !failed.length;
	return {
		files,
		passed: run.tests.length - failed.length,
		total: run.tests.length,
		ok,
		failed,
		tail: ok ? undefined : run.output.slice(-1_500)
	};
}

function readReport(path: string): Report {
	try {
		return JSON.parse(readFileSync(path, 'utf8')) as Report;
	} catch {
		return {};
	}
}
