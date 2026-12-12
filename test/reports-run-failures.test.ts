import type * as ChildProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { expect, test, vi } from 'vitest';
import { browserRun, runPassed, serving } from './support/browserRun';
import { runFailures, type RunReport } from './support/runFailures';

const red = String.fromCharCode(27) + '[31m';
const plain = String.fromCharCode(27) + '[39m';
const assertion =
	`Error: ${red}expect(${plain}locator).toHaveCount(expected) failed\n\n` +
	"Locator:  getByRole('region', { name: 'Earlier reports' }).locator('.evidence-card')\n" +
	'Expected: 1\nReceived: 0';
const passing = { status: 'expected', results: [{ errors: [] }] };
const report: RunReport = {
	suites: [
		{
			specs: [
				{
					title: 'earlier reports keep their outcome, date and the revision they recorded',
					file: 'harness-legacy.spec.ts',
					line: 6,
					tests: [
						{
							status: 'unexpected',
							results: [
								{ errors: [{ message: assertion }, { message: 'Error: a later one' }] },
								{ errors: [{ message: 'Error: what a retry said' }] }
							]
						}
					]
				}
			]
		},
		{
			specs: [
				{ title: 'a passing one', file: 'harness-routes.spec.ts', line: 15, tests: [passing] }
			],
			suites: [
				{
					specs: [
						{
							title: 'inside a group',
							file: 'project-reports.spec.ts',
							line: 20,
							tests: [
								{ status: 'unexpected', results: [{ error: { message: 'Error: timed out' } }] }
							]
						}
					]
				}
			]
		}
	]
};

test('a failed run names each failed test with the first error it raised, without colour codes', () => {
	const [first, second, ...rest] = runFailures(report);
	expect(first).toBe(
		'harness-legacy.spec.ts:6 › earlier reports keep their outcome, date and the revision they recorded\n' +
			'Error: expect(locator).toHaveCount(expected) failed\n\n' +
			"Locator:  getByRole('region', { name: 'Earlier reports' }).locator('.evidence-card')\n" +
			'Expected: 1\nReceived: 0'
	);
	expect(second).toBe('project-reports.spec.ts:20 › inside a group\nError: timed out');
	expect(rest).toEqual([]);
});

vi.mock('./support/workers', () => ({ freePort: async () => 1234 }));
vi.mock('node:child_process', async (original) => ({
	...(await original<typeof ChildProcess>()),
	spawn: vi.fn(() =>
		Object.assign(new EventEmitter(), {
			stdout: new EventEmitter(),
			stderr: new EventEmitter()
		})
	)
}));

// Exercise the real webServer command with shell stand-ins. No ports, builds or servers.
async function startupCommand() {
	vi.doMock('../packages/reports/src/utils/e2e-fixtures/e2eFixtures', () => ({
		openE2eRun: () => ({
			console: '/mock',
			analytics: '/mock',
			reports: '/mock',
			build: '/mock',
			site: () => '/mock'
		})
	}));
	for (const key of [
		'PROJECT_REPORTS_HOME',
		'HARNESS_ANALYTICS_HOME',
		'HARNESS_ANALYTICS_DISABLED'
	])
		vi.stubEnv(key, process.env[key]);
	vi.stubEnv('HARNESS_VERIFY', '1');
	vi.stubEnv('HARNESS_VERIFY_ENTITY', undefined);
	vi.stubEnv('HARNESS_VERIFY_REVISION', undefined);
	vi.stubEnv('HARNESS_EVIDENCE_DIR', undefined);
	vi.stubEnv('HARNESS_REPORTS_STARTUP_TRACE', '1');
	try {
		const { default: config } = await import('../packages/reports/playwright.config');
		const server = Array.isArray(config.webServer) && config.webServer[1];
		if (!server) throw new Error('Missing Reports application server');
		expect(server.timeout).toBe(420_000);
		return server.command;
	} finally {
		vi.unstubAllEnvs();
		vi.doUnmock('../packages/reports/src/utils/e2e-fixtures/e2eFixtures');
	}
}

async function startupTrace(command: string, scratch: string, name: string, stop: string) {
	const run = await browserRun(name, scratch, []);
	const child = vi.mocked(spawn).mock.results.at(-1)?.value;
	child.stderr.emit('data', Buffer.from('x'.repeat(2100) + 'private fixture text'));
	const options = vi.mocked(spawn).mock.calls.at(-1)?.[2];
	const trace = options?.env?.HARNESS_REPORTS_STARTUP_TRACE;
	expect(trace).toBe(join(scratch, name + '-startup.log'));
	const script = 'bun() { echo "$1"; test "$1" != "$stop"; }\n' + command;
	const result = spawnSync('/bin/sh', ['-c', script], {
		env: { PATH: '/usr/bin:/bin', stop, HARNESS_REPORTS_STARTUP_TRACE: trace },
		encoding: 'utf8'
	});
	expect(result.status).toBe(stop ? 1 : 0);
	return { run, stdout: result.stdout };
}

test('a run that failed outside any test says what stopped it, and a clean report says nothing', async () => {
	const stopped = { errors: [{ message: 'Error: Process from config.webServer exited early.' }] };
	expect(runFailures(stopped)).toEqual(['Error: Process from config.webServer exited early.']);
	expect(runFailures({ suites: [{ specs: [] }] })).toEqual([]);
	expect(runFailures({})).toEqual([]);

	const command = await startupCommand();
	const scratch = mkdtempSync(join(tmpdir(), 'reports startup '));
	try {
		const freeze = await startupTrace(command, scratch, 'first', 'scripts/freeze-build.ts');
		const ready = await startupTrace(command, scratch, 'second', '');
		expect(freeze.stdout.trim().split('\n')).toEqual([
			'scripts/seed-sites.ts',
			'scripts/seed-e2e.ts',
			'scripts/seed-harness-console.ts',
			'scripts/freeze-build.ts'
		]);
		const error = await serving(freeze.run, 0).catch((reason: Error) => reason.message);
		expect(error).toContain('Reports startup: sites +');
		expect(error).toMatch(/sites \+\d+s → reports \+\d+s → console \+\d+s → freeze \+\d+s/);
		expect(error).not.toContain('private fixture text');
		expect(error).not.toContain('health');
		expect(ready.run.output()).toMatch(/health \+\d+s/);
		expect(ready.stdout.trim().endsWith('/mock/index.js')).toBe(true);
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
});

test('the error of a failed run carries its first failing assertion, which its output leaves out', async () => {
	const output =
		'[1/28] tests/e2e/harness-legacy.spec.ts:6:1 › earlier reports\n  1 failed\n  27 passed';
	const run = {
		finished: Promise.resolve(1),
		failures: () => runFailures(report),
		output: () => output
	};
	const failure = await runPassed(run, 'second').catch((error: Error) => error.message);
	expect(failure).toContain('The second run exited 1.');
	expect(failure).toContain('Expected: 1\nReceived: 0');
	expect(output).not.toContain('Received: 0');
	// The assertion comes first; the end of the output follows it.
	expect(failure?.indexOf('Received: 0')).toBeLessThan(failure?.indexOf('27 passed') ?? 0);

	const silent = { finished: Promise.resolve(1), failures: () => [], output: () => 'crashed' };
	await expect(runPassed(silent, 'first')).rejects.toThrow('It reported no failed test.');
	await expect(
		runPassed({ ...silent, finished: Promise.resolve(0) }, 'first')
	).resolves.toBeUndefined();
});
