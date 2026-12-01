// @harness-uid u_h2cj5iwl23
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

export interface StepCheckResult {
	ok: boolean;
	diagnostic: string;
	durationMs: number;
}

/** Run one scratch test file and report the exact failure text for the next step prompt. */
export type StepCheck = (file: string, signal: AbortSignal) => Promise<StepCheckResult>;

type Report = {
	testResults?: {
		message?: string;
		assertionResults?: { status: string; fullName: string; failureMessages?: string[] }[];
	}[];
};

/** The package a repository-relative test path runs in: `packages/<name>` or the root. */
export function stepWorkspace(file: string): string {
	const [first, second] = file.split('/');
	return first === 'packages' && second ? first + '/' + second : '.';
}

export function vitestStepCheck(cwd: string, timeoutMs = 120_000): StepCheck {
	return async (file, signal) => {
		const started = Date.now();
		const workspace = resolve(cwd, stepWorkspace(file));
		const directory = await mkdtemp(join(tmpdir(), 'harness-step-check-'));
		const report = join(directory, 'report.json');
		try {
			const output = await runVitest(
				[
					join(cwd, 'node_modules/vitest/vitest.mjs'),
					'run',
					relative(workspace, resolve(cwd, file)),
					'--maxWorkers',
					'1',
					'--reporter=json',
					'--outputFile',
					report
				],
				{ cwd: workspace, signal, timeout: timeoutMs }
			);
			const parsed = await readFile(report, 'utf8').then(
				(text) => JSON.parse(text) as Report,
				() => undefined
			);
			const result = readReport(parsed, output, cwd);
			return { ...result, durationMs: Date.now() - started };
		} finally {
			await rm(directory, { recursive: true, force: true });
		}
	};
}

function runVitest(
	args: string[],
	options: { cwd: string; signal: AbortSignal; timeout: number }
): Promise<string> {
	return new Promise((done) => {
		execFile(
			'node',
			args,
			{ ...options, maxBuffer: 8 * 1024 * 1024, killSignal: 'SIGKILL' },
			(error, stdout, stderr) => {
				const killed = error && 'killed' in error && error.killed;
				done((killed ? 'The test run timed out.\n' : '') + stdout + '\n' + stderr);
			}
		);
	});
}

export function readReport(
	report: Report | undefined,
	output: string,
	cwd: string
): { ok: boolean; diagnostic: string } {
	const suites = report?.testResults ?? [];
	const tests = suites.flatMap((suite) => suite.assertionResults ?? []);
	const failed = tests.filter((test) => test.status !== 'passed');
	if (tests.length && !failed.length) return { ok: true, diagnostic: '' };
	const messages = failed.length
		? failed.flatMap((test) => test.failureMessages ?? [])
		: suites.map((suite) => suite.message ?? '').filter(Boolean);
	const text = messages.length ? messages.join('\n') : output.slice(-3_000);
	return { ok: false, diagnostic: cleanDiagnostic(text, cwd) };
}

/** Keep the assertion text and the first frames; drop colour codes, absolute paths and deep stacks. */
export function cleanDiagnostic(text: string, cwd: string): string {
	let frames = 0;
	const kept = text
		// eslint-disable-next-line no-control-regex
		.replace(/\u001b\[[0-9;]*m/g, '')
		.split(cwd + '/')
		.join('')
		.split('\n')
		.filter((line) => !/^\s+at /.test(line) || (!line.includes('node_modules') && ++frames <= 3));
	return kept.join('\n').trim().slice(0, 1_800) || 'The test run failed without a message.';
}
