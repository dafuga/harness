// @harness-uid u_h2cj5iwl23
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { printedOutput } from './stepGuards';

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

const flake =
	/WebSocket closed without opened|Port \d+ is already in use|Target page, context or browser has been closed/;
let browserTurn: Promise<unknown> = Promise.resolve();

/**
 * One real Vitest run of a scratch file. Browser rows take turns inside this process, and a run
 * that fails on the shared browser tooling is repeated: that failure is never the model's to fix.
 */
export function vitestStepCheck(cwd: string, timeoutMs = 120_000): StepCheck {
	const once = (file: string, signal: AbortSignal) => runFile(cwd, file, signal, timeoutMs);
	return async (file, signal) => {
		const started = Date.now();
		const source = await readFile(resolve(cwd, file), 'utf8').catch(() => '');
		if (!source.includes('browserCase(async'))
			return { ...(await once(file, signal)), durationMs: Date.now() - started };
		const turn = browserTurn.then(async () => {
			let result = await once(file, signal);
			for (let retry = 0; retry < 2 && !result.ok && flake.test(result.diagnostic); retry++)
				result = await once(file, signal);
			return result;
		});
		browserTurn = turn.catch(() => undefined);
		return { ...(await turn), durationMs: Date.now() - started };
	};
}

async function runFile(cwd: string, file: string, signal: AbortSignal, timeoutMs: number) {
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
				'--reporter=default',
				'--outputFile',
				report
			],
			{ cwd: workspace, signal, timeout: timeoutMs }
		);
		const parsed = await readFile(report, 'utf8').then(
			(text) => JSON.parse(text) as Report,
			() => undefined
		);
		return readReport(parsed, output, cwd);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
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
	const printed = failed.length ? printedOutput(output) : '';
	return {
		ok: false,
		diagnostic: cleanDiagnostic(text, cwd) + (printed ? '\nPrinted by the body:\n' + printed : '')
	};
}

const timedOut =
	'Error: the test timed out after 5 seconds. An awaited promise never settled: find the await that cannot complete (a reply the fixture never delivers, or a promise awaited before the code that resolves it runs).';

/** Keep the assertion text and the first frames; drop colour codes, absolute paths and deep stacks. */
export function cleanDiagnostic(text: string, cwd: string): string {
	let frames = 0;
	const kept = text
		// eslint-disable-next-line no-control-regex
		.replace(/\u001b\[[0-9;]*m/g, '')
		.replace(/Error: STACK_TRACE_ERROR/g, timedOut)
		.split(cwd + '/')
		.join('')
		.split('\n')
		.filter((line) => !/^\s+at /.test(line) || (!line.includes('node_modules') && ++frames <= 3));
	return kept.join('\n').trim().slice(0, 1_800) || 'The test run failed without a message.';
}
